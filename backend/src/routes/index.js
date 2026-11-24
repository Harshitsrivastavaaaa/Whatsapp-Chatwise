const express = require('express');

const router = express.Router();

router.use(require('./events'));
router.use(require('./whatsapp'));
router.use(require('./settings'));
router.use(require('./activity'));
router.use(require('./knowledge'));
router.use(require('./ai'));
router.use(require('./drafts'));
router.use(require('./broadcast'));

module.exports = router;
