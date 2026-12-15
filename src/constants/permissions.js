const PERMISSIONS = Object.freeze({
  DASHBOARD_READ: 'dashboard.read',
  PROPERTY_READ: 'property.read',
  PROPERTY_CREATE: 'property.create',
  PROPERTY_UPDATE: 'property.update',
  PROPERTY_ARCHIVE: 'property.archive',
  PROJECT_READ: 'project.read',
  PROJECT_CREATE: 'project.create',
  PROJECT_UPDATE: 'project.update',
  BUDGET_READ: 'budget.read',
  BUDGET_UPDATE: 'budget.update',
  REPAIR_ITEM_CREATE: 'repair_item.create',
  REPAIR_ITEM_UPDATE: 'repair_item.update',
  PHOTO_READ: 'photo.read',
  PHOTO_UPLOAD: 'photo.upload',
  MESSAGE_READ: 'message.read',
  MESSAGE_SEND: 'message.send',
  USER_MANAGE: 'user.manage',
  ACCESS_ASSIGN: 'access.assign',
  SETTINGS_MANAGE: 'settings.manage',
});

module.exports = {
  PERMISSIONS,
  ALL_PERMISSION_KEYS: Object.freeze(Object.values(PERMISSIONS)),
};
