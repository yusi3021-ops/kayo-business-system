const mongoose = require('mongoose');

const permissionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    group: { type: String, required: true },
    description: { type: String, default: '' },
  },
  { timestamps: true, collection: 'permissions' }
);

module.exports = mongoose.model('Permission', permissionSchema);
