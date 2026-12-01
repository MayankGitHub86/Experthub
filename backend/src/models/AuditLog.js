import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  actorRole: {
    type: String,
    required: true,
  },
  action: {
    type: String,
    required: true,
    index: true,
  },
  targetType: {
    type: String,
    default: null,
  },
  targetId: {
    type: String,
    default: null,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  ip: {
    type: String,
    default: null,
  },
  requestId: {
    type: String,
    default: null,
  },
}, {
  timestamps: true,
});

auditLogSchema.index({ createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

export async function recordAuditLog({ actorId, actorRole, action, targetType = null, targetId = null, metadata = {}, req = null }) {
  try {
    await AuditLog.create({
      actorId,
      actorRole,
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      metadata,
      ip: req?.ip || null,
      requestId: req?.id || null,
    });
  } catch {
    // Audit logging must not crash business logic if DB write fails transiently
  }
}

export default AuditLog;
