const express = require('express');
const mongoose = require('mongoose');
const { createAccountUsageHandler } = require('@librechat/api');
const { readAccountUsage, SystemCapabilities } = require('@librechat/data-schemas');
const { requireCapability } = require('~/server/middleware/roles/capabilities');
const { requireJwtAuth } = require('~/server/middleware');

const requireSameOrigin = require('~/server/middleware/requireSameOrigin');

const router = express.Router();
router.get(
  '/',
  requireJwtAuth,
  requireCapability(SystemCapabilities.ACCESS_ADMIN),
  requireCapability(SystemCapabilities.READ_USAGE),
  createAccountUsageHandler((scope) => readAccountUsage(mongoose.connection, scope)),
);
router.post(
  '/registrations/:id/approve',
  requireJwtAuth,
  requireCapability(SystemCapabilities.ACCESS_ADMIN),
  requireSameOrigin,
  async (req, res) => {
    if (
      !process.env.REGISTRATION_APPROVER_ID ||
      req.user.id !== process.env.REGISTRATION_APPROVER_ID
    ) {
      return res.sendStatus(403);
    }
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
    const scope = { _id: req.params.id, tenantId: req.user.tenantId ?? null };
    const User = mongoose.model('User');
    const result = await User.updateOne(
      { ...scope, registrationPending: true },
      {
        $unset: { registrationPending: 1 },
        $set: { registrationApprovedAt: new Date(), registrationApprovedBy: req.user.id },
      },
    );
    if (
      result.matchedCount ||
      (await User.exists({ ...scope, registrationApprovedBy: req.user.id }))
    ) {
      return res.status(200).json({ approved: true });
    }
    return res.sendStatus(404);
  },
);
module.exports = router;
