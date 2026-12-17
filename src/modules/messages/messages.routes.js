const express = require('express');
const { z } = require('zod');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { authenticate } = require('../../middleware/authenticate');
const {
  requirePermission,
  requirePropertyAccess,
  getAccessiblePropertyWhere,
} = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { AppError } = require('../../utils/AppError');
const { serializeThread } = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

const createThreadSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  propertyId: z.string().min(1),
  projectId: z.string().optional().nullable(),
  tag: z.string().trim().max(60).default('Site Update'),
  messageText: z.string().trim().min(1).max(4000),
});

const sendMessageSchema = z.object({
  threadId: z.string().optional(),
  projectId: z.string().optional().nullable(),
  subject: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(60).optional(),
  text: z.string().trim().min(1).max(4000).optional(),
  body: z.string().trim().min(1).max(4000).optional(),
});

// Scoped thread inbox for `/messages`
router.get(
  '/messages/threads',
  requirePermission(PERMISSIONS.MESSAGE_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);

    const threads = await prisma.messageThread.findMany({
      where: { property: propertyWhere },
      include: {
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
        },
        readStates: {
          where: { userId: req.user.id },
          select: { lastReadAt: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return sendSuccess(res, {
      threads: threads.map((thread) => serializeThread(thread, req.user.id)),
    });
  })
);

router.post(
  '/messages/threads',
  requirePermission(PERMISSIONS.MESSAGE_SEND),
  validate({ body: createThreadSchema }),
  requirePropertyAccess(async (req, prisma) => {
    const prop = await prisma.property.findUnique({
      where: { id: req.body.propertyId },
      select: { id: true, archivedAt: true },
    });
    return !prop || prop.archivedAt ? null : prop.id;
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;

    if (b.projectId) {
      const proj = await prisma.project.findUnique({
        where: { id: b.projectId },
        select: { propertyId: true },
      });
      if (!proj || proj.propertyId !== b.propertyId) {
        throw new AppError(400, 'INVALID_RELATION', 'Project does not belong to this property.');
      }
    }

    const thread = await prisma.messageThread.create({
      data: {
        subject: b.subject,
        propertyId: b.propertyId,
        projectId: b.projectId || null,
        tag: b.tag || 'General',
        createdByUserId: req.user.id,
        messages: {
          create: {
            propertyId: b.propertyId,
            projectId: b.projectId || null,
            senderUserId: req.user.id,
            body: b.messageText,
          },
        },
      },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });

    return sendSuccess(
      res,
      { thread: serializeThread(thread, req.user.id) },
      {},
      201
    );
  })
);

router.get(
  '/properties/:propertyId/messages',
  requirePermission(PERMISSIONS.MESSAGE_READ),
  requirePropertyAccess((req) => req.params.propertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const threads = await prisma.messageThread.findMany({
      where: { propertyId: req.params.propertyId },
      include: {
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
        },
        readStates: {
          where: { userId: req.user.id },
          select: { lastReadAt: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return sendSuccess(res, {
      threads: threads.map((thread) => serializeThread(thread, req.user.id)),
    });
  })
);

router.post(
  '/properties/:propertyId/messages',
  requirePermission(PERMISSIONS.MESSAGE_SEND),
  requirePropertyAccess((req) => req.params.propertyId),
  validate({ body: sendMessageSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const messageBody = (b.body || b.text || '').trim();
    if (!messageBody) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Message text is required.');
    }

    let targetThreadId = b.threadId;
    if (targetThreadId) {
      const existingThread = await prisma.messageThread.findUnique({
        where: { id: targetThreadId },
      });
      if (!existingThread || existingThread.propertyId !== req.params.propertyId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Thread does not belong to the specified property.'
        );
      }
    } else {
      const newThread = await prisma.messageThread.create({
        data: {
          propertyId: req.params.propertyId,
          projectId: b.projectId || null,
          subject: b.subject || 'Property Update',
          tag: b.tag || 'General',
          createdByUserId: req.user.id,
        },
      });
      targetThreadId = newThread.id;
    }

    const updatedThread = await prisma.$transaction(async (tx) => {
      await tx.message.create({
        data: {
          threadId: targetThreadId,
          propertyId: req.params.propertyId,
          projectId: b.projectId || null,
          senderUserId: req.user.id,
          body: messageBody,
        },
      });

      await tx.messageThread.update({
        where: { id: targetThreadId },
        data: { updatedAt: new Date() },
      });

      return tx.messageThread.findUnique({
        where: { id: targetThreadId },
        include: {
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    });

    return sendSuccess(
      res,
      { thread: serializeThread(updatedThread, req.user.id) },
      {},
      201
    );
  })
);

router.post(
  '/messages/threads/:threadId/read',
  requirePermission(PERMISSIONS.MESSAGE_READ),
  requirePropertyAccess(async (req, prisma) => {
    const thread = await prisma.messageThread.findUnique({
      where: { id: req.params.threadId },
      select: { propertyId: true },
    });
    return thread?.propertyId || null;
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const lastReadAt = new Date();
    await prisma.messageThreadRead.upsert({
      where: {
        userId_threadId: {
          userId: req.user.id,
          threadId: req.params.threadId,
        },
      },
      create: {
        userId: req.user.id,
        threadId: req.params.threadId,
        lastReadAt,
      },
      update: { lastReadAt },
    });

    return sendSuccess(res, {
      threadId: req.params.threadId,
      lastReadAt: lastReadAt.toISOString(),
      unread: false,
    });
  })
);

module.exports = router;
