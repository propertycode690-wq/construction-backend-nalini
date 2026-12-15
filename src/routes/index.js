const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('../modules/auth/auth.routes');
const dashboardRoutes = require('../modules/dashboard/dashboard.routes');
const propertiesRoutes = require('../modules/properties/properties.routes');
const projectsRoutes = require('../modules/projects/projects.routes');
const budgetsRoutes = require('../modules/budgets/budgets.routes');
const photosRoutes = require('../modules/photos/photos.routes');
const messagesRoutes = require('../modules/messages/messages.routes');
const usersRoutes = require('../modules/users/users.routes');
const settingsRoutes = require('../modules/settings/settings.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/properties', propertiesRoutes);
router.use('/projects', projectsRoutes);
router.use('/', budgetsRoutes);
router.use('/', photosRoutes);
router.use('/', messagesRoutes);
router.use('/users', usersRoutes);
router.use('/settings', settingsRoutes);

module.exports = router;
