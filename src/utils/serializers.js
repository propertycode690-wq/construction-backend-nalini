const { ROLE_UI_LABELS } = require('../constants/roles');
const { computeItemVariance, toCents, centsToDecimalString } = require('./decimal');

function toIsoDate(dt) {
  if (!dt) return '';
  const d = dt instanceof Date ? dt : new Date(dt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function safeJsonParse(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function serializeUser(user) {
  const roleCode = user.role?.code || user.roleCode;
  const roleLabel = ROLE_UI_LABELS[roleCode] || user.role?.name || roleCode;
  const statusLabel =
    user.status === 'ACTIVE'
      ? 'Active'
      : user.status === 'INACTIVE'
      ? 'Inactive'
      : 'Invited';

  const assignedPropertyIds = user.propertyAccesses
    ? user.propertyAccesses.map((pa) => pa.propertyId)
    : user.assignedPropertyIds || [];

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    title: user.title || '',
    specialty: user.specialty || '',
    avatar:
      user.avatar ||
      user.name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .toUpperCase()
        .slice(0, 2),
    role: roleLabel,
    roleCode,
    status: statusLabel,
    statusCode: user.status,
    assignedPropertyIds,
    permissions: user.role?.permissions
      ? user.role.permissions.map((rp) => rp.permission.key)
      : user.permissions || [],
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

function serializeProperty(prop) {
  const purchasePrice = Number(prop.purchasePrice) || 0;
  const rehabBudget = Number(prop.rehabBudget) || 0;
  const afterRepairValue = Number(prop.afterRepairValue) || 0;
  const asIsValue = prop.asIsValue !== null && prop.asIsValue !== undefined ? Number(prop.asIsValue) : null;
  const holdingCostsMonthly = Number(prop.holdingCostsMonthly) || 0;

  const customAmenities = safeJsonParse(prop.amenitiesJson, []);
  const flagAmenities = [];
  if (prop.finishedBasement && !customAmenities.some((a) => /basement/i.test(a))) {
    flagAmenities.push('Finished Basement');
  }
  if (prop.pool && !customAmenities.some((a) => /pool/i.test(a))) {
    flagAmenities.push('Pool');
  }
  if (prop.cabana && !customAmenities.some((a) => /cabana/i.test(a))) {
    flagAmenities.push('Cabana');
  }
  if (prop.adu && !customAmenities.some((a) => /adu/i.test(a))) {
    flagAmenities.push('ADU');
  }
  if (prop.boatStorage && !customAmenities.some((a) => /boat/i.test(a))) {
    flagAmenities.push('Boat Storage');
  }

  return {
    id: prop.id,
    name: prop.name,
    address: prop.addressLine1,
    addressLine1: prop.addressLine1,
    addressLine2: prop.addressLine2 || '',
    city: prop.city,
    state: prop.state,
    zip: prop.postalCode,
    postalCode: prop.postalCode,
    country: prop.country,
    propertyType: prop.propertyType,
    status: prop.status,
    bedrooms: prop.bedrooms,
    bathrooms: Number(prop.bathrooms),
    yearBuilt: prop.yearBuilt,
    sqft: prop.renovatedSquareFeet || prop.originalSquareFeet,
    originalSquareFeet: prop.originalSquareFeet,
    renovatedSquareFeet: prop.renovatedSquareFeet,
    lotSize: prop.lotSize || '',
    acquisitionDate: toIsoDate(prop.renovationStartDate),
    renovationStartDate: toIsoDate(prop.renovationStartDate),
    targetCompletionDate: toIsoDate(prop.targetCompletionDate),
    purchasePrice,
    asIsValue,
    allocatedRenovationBudget: rehabBudget,
    rehabBudget,
    estimatedAfterRepairValue: afterRepairValue,
    afterRepairValue,
    holdingCostsMonthly,
    financingType: prop.financingType || '',
    finishedBasement: prop.finishedBasement,
    pool: prop.pool,
    cabana: prop.cabana,
    adu: prop.adu,
    boatStorage: prop.boatStorage,
    amenities: [...customAmenities, ...flagAmenities],
    notes: prop.notes || '',
    coverPhoto: prop.coverPhotoUrl || '',
    archivedAt: prop.archivedAt ? prop.archivedAt.toISOString() : null,
  };
}

function serializeProject(proj) {
  return {
    id: proj.id,
    propertyId: proj.propertyId,
    name: proj.name,
    type: proj.projectType,
    projectType: proj.projectType,
    status: proj.status,
    priority: proj.priority,
    managerId: proj.projectManagerUserId || '',
    projectManagerUserId: proj.projectManagerUserId || null,
    managerName: proj.projectManager?.name || proj.managerName || '',
    managerPhone: proj.projectManager?.phone || proj.managerPhone || '',
    managerEmail: proj.projectManager?.email || proj.managerEmail || '',
    startDate: toIsoDate(proj.startDate),
    endDate: toIsoDate(proj.targetCompletionDate),
    targetCompletionDate: toIsoDate(proj.targetCompletionDate),
    actualCompletionDate: toIsoDate(proj.actualCompletionDate),
    completionPercent: proj.completionPercent,
    permitNumber: proj.permitNumber || '',
    contractor: proj.contractor || '',
    description: proj.description || '',
    milestones: (proj.milestones || [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => ({
        id: m.id,
        title: m.title,
        status: m.status,
        dueDate: toIsoDate(m.dueDate),
      })),
  };
}

function serializeRepairItem(item) {
  const calc = computeItemVariance(item.estimatedCost, item.finalCost);
  return {
    id: item.id,
    propertyId: item.project?.propertyId || item.propertyId || '',
    projectId: item.projectId,
    category: item.category,
    item: item.name,
    name: item.name,
    description: item.description || '',
    notes: item.description || '',
    vendor: item.vendor || '',
    estimatedCost: Number(calc.estimatedCost),
    estimatedCostDecimal: calc.estimatedCost,
    // Keep null when unknown so missing final cost is never treated as 0
    finalCost: calc.finalCost !== null ? Number(calc.finalCost) : null,
    finalCostDecimal: calc.finalCost,
    variance: calc.variance !== null ? Number(calc.variance) : null,
    varianceDecimal: calc.variance,
    varianceStatus: calc.varianceStatus,
    status: item.status,
    completedAt: item.completedAt ? toIsoDate(item.completedAt) : null,
  };
}

function summarizeRepairItems(items) {
  let estCents = 0;
  let finKnownCents = 0;
  let estForKnownFinCents = 0;
  let estPendingCents = 0;
  let pendingFinalCostCount = 0;
  let paidCents = 0;
  let invoicedCents = 0;
  let committedCents = 0;
  let estimatedStatusCents = 0;

  for (const item of items) {
    const e = toCents(item.estimatedCost) ?? 0;
    const f = toCents(item.finalCost);
    estCents += e;
    if (f === null) {
      pendingFinalCostCount += 1;
      estPendingCents += e;
    } else {
      finKnownCents += f;
      estForKnownFinCents += e;
    }

    if (item.status === 'Paid') {
      paidCents += f ?? 0;
    } else if (item.status === 'Invoiced') {
      invoicedCents += f ?? 0;
    } else if (item.status === 'Committed') {
      committedCents += f ?? e;
    } else if (item.status === 'Estimated') {
      estimatedStatusCents += f ?? e;
    }
  }

  const totalVarianceCents = finKnownCents - estCents;
  const knownVarianceCents = finKnownCents - estForKnownFinCents;
  return {
    itemCount: items.length,
    pendingFinalCostCount,
    estimatedTotal: centsToDecimalString(estCents),
    finalKnownTotal: centsToDecimalString(finKnownCents),
    totalVariance: centsToDecimalString(totalVarianceCents),
    pendingEstimatedTotal: centsToDecimalString(estPendingCents),
    knownVarianceTotal: centsToDecimalString(knownVarianceCents),
    paidTotal: centsToDecimalString(paidCents),
    invoicedTotal: centsToDecimalString(invoicedCents),
    committedTotal: centsToDecimalString(committedCents),
    estimatedStatusTotal: centsToDecimalString(estimatedStatusCents),
  };
}

const STAGE_LABEL_MAP = {
  BEFORE: 'Before',
  DURING: 'During',
  COMPLETED_WORK: 'After',
  AFTER: 'After',
};

function serializePhoto(photo, baseUrl = '/api/v1') {
  const url = photo.storageKey
    ? `${baseUrl}/photos/${photo.id}/file`
    : photo.externalUrl || '';

  return {
    id: photo.id,
    propertyId: photo.propertyId,
    projectId: photo.projectId || '',
    repairItemId: photo.repairItemId || '',
    stage: STAGE_LABEL_MAP[photo.stage] || 'During',
    category: photo.stage,
    title: photo.title,
    caption: photo.caption || '',
    room: photo.room || 'General',
    takenDate: toIsoDate(photo.takenDate),
    uploadedBy: photo.uploadedBy?.name || 'System User',
    url,
  };
}

function formatMessageTimestamp(dt) {
  if (!dt) return '';
  const d = dt instanceof Date ? dt : new Date(dt);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function serializeThread(thread, userId) {
  const lastReadAt = thread.readStates?.[0]?.lastReadAt
    ? new Date(thread.readStates[0].lastReadAt)
    : null;
  const unread = (thread.messages || []).some((message) => {
    if (message.senderUserId === userId) return false;
    if (!lastReadAt) return true;
    return new Date(message.createdAt) > lastReadAt;
  });

  return {
    id: thread.id,
    subject: thread.subject,
    propertyId: thread.propertyId,
    projectId: thread.projectId || '',
    tag: thread.tag,
    unread,
    messages: (thread.messages || [])
      .filter((m) => !m.deletedAt)
      .map((m) => ({
        id: m.id,
        senderId: m.senderUserId,
        timestamp: formatMessageTimestamp(m.createdAt),
        createdAt: m.createdAt.toISOString(),
        text: m.body,
        body: m.body,
      })),
  };
}

module.exports = {
  toIsoDate,
  serializeUser,
  serializeProperty,
  serializeProject,
  serializeRepairItem,
  summarizeRepairItems,
  serializePhoto,
  serializeThread,
};
