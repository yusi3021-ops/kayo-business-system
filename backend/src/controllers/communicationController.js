const { Request, Message, Notification } = require('../models');
const { createNotification } = require('../utilities/notifications');
const { logAudit } = require('../utilities/audit');

async function listRequests(req, res, next) {
  try {
    const filter = { businessId: req.businessId };
    if (req.user.role !== 'ADMIN') filter.createdBy = req.user._id;
    if (req.query.status) filter.status = req.query.status;

    const requests = await Request.find(filter)
      .sort({ createdAt: -1 })
      .populate('productId', 'name productCode')
      .lean();

    const ids = requests.map((r) => r._id);
    const messages = await Message.find({ businessId: req.businessId, requestId: { $in: ids } })
      .sort({ createdAt: 1 })
      .lean();

    const msgMap = new Map();
    for (const m of messages) {
      const k = String(m.requestId);
      if (!msgMap.has(k)) msgMap.set(k, []);
      msgMap.get(k).push(m);
    }

    res.json({
      success: true,
      requests: requests.map((r) => ({ ...r, messages: msgMap.get(String(r._id)) || [] })),
    });
  } catch (err) {
    next(err);
  }
}

async function createRequest(req, res, next) {
  try {
    const { type = 'general', subject, body, productId = null, priority = 'normal' } = req.body;
    if (!subject || !body) {
      return res.status(400).json({ success: false, message: 'Subject and message body are required.' });
    }

    const request = await Request.create({
      businessId: req.businessId,
      type,
      subject: String(subject).trim(),
      body: String(body).trim(),
      productId: productId || null,
      priority,
      status: 'pending',
      createdBy: req.user._id,
      createdByName: req.user.fullName,
      createdByRole: req.user.role,
    });

    await createNotification({
      businessId: req.businessId,
      recipientRole: 'ADMIN',
      type: 'pending_request',
      severity: priority === 'urgent' || priority === 'high' ? 'warning' : 'info',
      title: `New ${type.replace('_', ' ')} Request`,
      message: `${req.user.fullName} (${req.user.role}): ${request.subject}`,
      referenceModel: 'Request',
      referenceId: request._id,
    });

    res.status(201).json({ success: true, request });
  } catch (err) {
    next(err);
  }
}

async function replyToRequest(req, res, next) {
  try {
    const { body } = req.body;
    if (!body || !String(body).trim()) {
      return res.status(400).json({ success: false, message: 'Reply message is required.' });
    }

    const request = await Request.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!request) return res.status(404).json({ success: false, message: 'Request not found.' });
    if (req.user.role !== 'ADMIN' && String(request.createdBy) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    const msg = await Message.create({
      businessId: req.businessId,
      requestId: request._id,
      senderId: req.user._id,
      senderName: req.user.fullName,
      senderRole: req.user.role,
      body: String(body).trim(),
      readBy: [req.user._id],
    });

    if (req.user.role === 'ADMIN') {
      await createNotification({
        businessId: req.businessId,
        recipientRole: request.createdByRole,
        recipientUserId: request.createdBy,
        type: 'pending_request',
        severity: 'info',
        title: 'Admin Replied to Your Request',
        message: `${request.subject}: ${msg.body.slice(0, 100)}`,
        referenceModel: 'Request',
        referenceId: request._id,
      });
    }

    res.status(201).json({ success: true, message: msg });
  } catch (err) {
    next(err);
  }
}

async function updateRequestStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!['pending', 'in_review', 'approved', 'rejected', 'resolved'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status.' });
    }
    const request = await Request.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!request) return res.status(404).json({ success: false, message: 'Request not found.' });

    request.status = status;
    if (['approved', 'rejected', 'resolved'].includes(status)) {
      request.resolvedBy = req.user._id;
      request.resolvedAt = new Date();
    }
    await request.save();

    await createNotification({
      businessId: req.businessId,
      recipientRole: request.createdByRole,
      recipientUserId: request.createdBy,
      type: 'pending_request',
      severity: status === 'rejected' ? 'warning' : 'success',
      title: `Request ${status.replace('_', ' ')}`,
      message: `Your request "${request.subject}" is now ${status}.`,
      referenceModel: 'Request',
      referenceId: request._id,
    });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'REQUEST_STATUS_UPDATED',
      entity: 'Request',
      entityId: request._id,
      details: { status },
    });

    res.json({ success: true, request });
  } catch (err) {
    next(err);
  }
}

async function listNotifications(req, res, next) {
  try {
    const roleFilter =
      req.user.role === 'ADMIN'
        ? { $or: [{ recipientRole: 'ADMIN' }, { recipientRole: 'ALL' }, { recipientUserId: req.user._id }] }
        : { $or: [{ recipientUserId: req.user._id }, { recipientRole: req.user.role, recipientUserId: null }, { recipientRole: 'ALL' }] };

    const notifications = await Notification.find({ businessId: req.businessId, ...roleFilter })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ success: true, notifications, unreadCount });
  } catch (err) {
    next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    if (req.params.id === 'all') {
      await Notification.updateMany({ businessId: req.businessId, isRead: false }, { $set: { isRead: true, readAt: new Date() } });
      return res.json({ success: true });
    }
    await Notification.updateOne(
      { _id: req.params.id, businessId: req.businessId },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listRequests,
  createRequest,
  replyToRequest,
  updateRequestStatus,
  listNotifications,
  markNotificationRead,
};
