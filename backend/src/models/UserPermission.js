const mongoose = require('mongoose');

const userPermissionSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    permissionKey: { type: String, required: true },
    granted: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'user_permissions' }
);

userPermissionSchema.index({ businessId: 1, userId: 1, permissionKey: 1 }, { unique: true });

module.exports = mongoose.model('UserPermission', userPermissionSchema);
