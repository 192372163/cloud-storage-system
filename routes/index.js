import billingRoutes from './billing.routes.js';
import { Router } from 'express';
import authRoutes from './auth.routes.js';
import folderRoutes from './folder.routes.js';
import fileRoutes from './file.routes.js';
import shareRoutes from './share.routes.js';
import trashRoutes from './trash.routes.js';
import screenShareRoutes from './screen-share.routes.js';
import assistantRoutes from './assistant.routes.js';

const router = Router();
router.use('/auth', authRoutes);
router.use('/billing', billingRoutes);
router.use('/folders', folderRoutes);
router.use('/files', fileRoutes);
router.use('/shares', shareRoutes);
router.use('/trash', trashRoutes);
router.use('/screen-shares', screenShareRoutes);
router.use('/mcp', assistantRoutes);

export default router;
