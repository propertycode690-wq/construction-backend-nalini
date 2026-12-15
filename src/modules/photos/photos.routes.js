const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { getPrismaClient } = require('../../config/prisma');
const {
  ALLOWED_IMAGE_MIME_TYPES,
  maxUploadSizeBytes,
  resolveUploadRoot,
} = require('../../config/storage');
const { PERMISSIONS } = require('../../constants/permissions');
const { authenticate } = require('../../middleware/authenticate');
const {
  requirePermission,
  requirePropertyAccess,
  assertUserHasPropertyAccess,
  getAccessiblePropertyWhere,
} = require('../../middleware/authorize');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { AppError } = require('../../utils/AppError');
const { serializePhoto } = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

const uploadRoot = resolveUploadRoot();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadRoot),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: maxUploadSizeBytes },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      return cb(
        new AppError(400, 'INVALID_FILE_TYPE', 'Only JPEG, PNG, and WebP images are allowed.')
      );
    }
    return cb(null, true);
  },
});

function normalizeStage(stageInput) {
  const s = String(stageInput || 'DURING').trim().toUpperCase();
  if (s === 'BEFORE') return 'BEFORE';
  if (s === 'AFTER') return 'AFTER';
  if (s === 'COMPLETED_WORK') return 'COMPLETED_WORK';
  return 'DURING';
}

function safeCleanupFile(filePath) {
  if (!filePath) return;
  fs.unlink(filePath, () => {});
}

// Scoped gallery list for `/photos`
router.get(
  '/photos',
  requirePermission(PERMISSIONS.PHOTO_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const { propertyId, stage } = req.query;

    const where = { property: propertyWhere };
    if (propertyId && propertyId !== 'All') {
      await assertUserHasPropertyAccess(req.user, String(propertyId));
      where.propertyId = String(propertyId);
    }
    if (stage && stage !== 'All') {
      where.stage = normalizeStage(stage);
    }

    const list = await prisma.photo.findMany({
      where,
      include: { uploadedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, { photos: list.map((p) => serializePhoto(p)) });
  })
);

async function handleCreatePhoto({
  req,
  res,
  propertyId,
  projectId = null,
  repairItemId = null,
}) {
  const prisma = getPrismaClient();
  const uploadedFile = req.file;
  const externalUrl = req.body.url || req.body.externalUrl || null;

  if (!uploadedFile && !externalUrl) {
    throw new AppError(400, 'PHOTO_REQUIRED', 'Please provide an image file or valid photo URL.');
  }
  if (!uploadedFile && externalUrl) {
    const trimmedUrl = String(externalUrl).trim();
    const isSafeUrl =
      /^https?:\/\//i.test(trimmedUrl) ||
      trimmedUrl.startsWith('/uploads/') ||
      trimmedUrl.startsWith('/api/v1/');
    if (!isSafeUrl) {
      throw new AppError(
        400,
        'INVALID_PHOTO_URL',
        'Photo URL must start with http://, https://, or a valid relative upload path.'
      );
    }
  }

  try {
    // Verify parent integrity (property, optional project, optional repair item belong together)
    const prop = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!prop || prop.archivedAt) {
      throw new AppError(404, 'NOT_FOUND', 'Property not found.');
    }

    const resolvedProjectId = projectId || req.body.projectId || null;
    if (resolvedProjectId) {
      const proj = await prisma.project.findUnique({ where: { id: resolvedProjectId } });
      if (!proj || proj.propertyId !== propertyId) {
        throw new AppError(400, 'INVALID_RELATION', 'Project does not belong to this property.');
      }
    }

    const resolvedRepairId = repairItemId || req.body.repairItemId || null;
    if (resolvedRepairId) {
      const repair = await prisma.repairItem.findUnique({
        where: { id: resolvedRepairId },
        include: { project: { select: { propertyId: true } } },
      });
      if (!repair || repair.project.propertyId !== propertyId) {
        throw new AppError(400, 'INVALID_RELATION', 'Repair item does not belong to this property.');
      }
    }

    const created = await prisma.photo.create({
      data: {
        propertyId,
        projectId: resolvedProjectId,
        repairItemId: resolvedRepairId,
        stage: normalizeStage(req.body.stage || req.body.category),
        title: (req.body.title || 'Site Progress Photo').trim(),
        caption: req.body.caption || null,
        room: req.body.room || 'General',
        takenDate: req.body.takenDate ? new Date(req.body.takenDate) : new Date(),
        storageKey: uploadedFile ? uploadedFile.filename : null,
        externalUrl: uploadedFile ? null : externalUrl,
        originalFileName: uploadedFile ? uploadedFile.originalname : null,
        mimeType: uploadedFile ? uploadedFile.mimetype : null,
        fileSize: uploadedFile ? uploadedFile.size : null,
        uploadedByUserId: req.user.id,
      },
      include: { uploadedBy: { select: { id: true, name: true } } },
    });

    return sendSuccess(res, { photo: serializePhoto(created) }, {}, 201);
  } catch (err) {
    safeCleanupFile(uploadedFile?.path);
    throw err;
  }
}

router.post(
  '/properties/:propertyId/photos',
  requirePermission(PERMISSIONS.PHOTO_UPLOAD),
  requirePropertyAccess((req) => req.params.propertyId),
  upload.single('file'),
  asyncHandler(async (req, res) =>
    handleCreatePhoto({ req, res, propertyId: req.params.propertyId })
  )
);

router.post(
  '/projects/:projectId/photos',
  requirePermission(PERMISSIONS.PHOTO_UPLOAD),
  requirePropertyAccess(async (req, prisma) => {
    const proj = await prisma.project.findUnique({
      where: { id: req.params.projectId },
      select: { propertyId: true, archivedAt: true },
    });
    return !proj || proj.archivedAt ? null : proj.propertyId;
  }),
  upload.single('file'),
  asyncHandler(async (req, res) =>
    handleCreatePhoto({
      req,
      res,
      propertyId: req.resolvedPropertyId,
      projectId: req.params.projectId,
    })
  )
);

router.post(
  '/repair-items/:repairItemId/photos',
  requirePermission(PERMISSIONS.PHOTO_UPLOAD),
  requirePropertyAccess(async (req, prisma) => {
    const item = await prisma.repairItem.findUnique({
      where: { id: req.params.repairItemId },
      include: { project: { select: { propertyId: true } } },
    });
    return item?.project?.propertyId || null;
  }),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const item = await prisma.repairItem.findUnique({
      where: { id: req.params.repairItemId },
      select: { projectId: true },
    });
    return handleCreatePhoto({
      req,
      res,
      propertyId: req.resolvedPropertyId,
      projectId: item?.projectId || null,
      repairItemId: req.params.repairItemId,
    });
  })
);

router.get(
  '/photos/:photoId',
  requirePermission(PERMISSIONS.PHOTO_READ),
  requirePropertyAccess(async (req, prisma) => {
    const ph = await prisma.photo.findUnique({
      where: { id: req.params.photoId },
      select: { propertyId: true },
    });
    return ph?.propertyId || null;
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const ph = await prisma.photo.findUnique({
      where: { id: req.params.photoId },
      include: { uploadedBy: { select: { id: true, name: true } } },
    });
    return sendSuccess(res, { photo: serializePhoto(ph) });
  })
);

// Protected file download stream for locally uploaded photos
router.get(
  '/photos/:photoId/file',
  requirePermission(PERMISSIONS.PHOTO_READ),
  requirePropertyAccess(async (req, prisma) => {
    const ph = await prisma.photo.findUnique({
      where: { id: req.params.photoId },
      select: { propertyId: true },
    });
    return ph?.propertyId || null;
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const ph = await prisma.photo.findUnique({
      where: { id: req.params.photoId },
    });
    if (!ph || !ph.storageKey) {
      throw new AppError(404, 'NOT_FOUND', 'Stored photo file not found.');
    }
    const resolved = path.resolve(uploadRoot, path.basename(ph.storageKey));
    if (!resolved.startsWith(uploadRoot) || !fs.existsSync(resolved)) {
      throw new AppError(404, 'NOT_FOUND', 'Photo file missing on disk.');
    }
    if (ph.mimeType) res.type(ph.mimeType);
    return res.sendFile(resolved);
  })
);

router.delete(
  '/photos/:photoId',
  requirePermission(PERMISSIONS.PHOTO_UPLOAD),
  requirePropertyAccess(async (req, prisma) => {
    const ph = await prisma.photo.findUnique({
      where: { id: req.params.photoId },
      select: { propertyId: true },
    });
    return ph?.propertyId || null;
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const deleted = await prisma.photo.delete({
      where: { id: req.params.photoId },
    });
    if (deleted.storageKey) {
      safeCleanupFile(path.resolve(uploadRoot, path.basename(deleted.storageKey)));
    }
    return sendSuccess(res, { deleted: true, id: deleted.id });
  })
);

module.exports = router;
