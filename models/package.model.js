const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Menu item name is required'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Menu item description is required'],
    trim: true
  },
  foodCategory: {
    type: String,
    required: [true, 'Food category is required'],
    trim: true
  },
  image: {
    type: String,
    trim: true
  }
});

const packageSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Package name is required'],
    trim: true,
    lowercase: true
  },
  description: {
    type: String,
    required: [true, 'Package description is required'],
    trim: true
  },
  category: {
    type: String,
    trim: true
  },
  images: {
    type: [String],
    default: []
  },
  pricePerPerson: {
    type: Number,
    required: [true, 'Price per person is required'],
    min: [0.01, 'Price must be above 0']
  },
  minimumGuests: {
    type: Number,
    required: [true, 'Minimum guests is required'],
    min: [1, 'Minimum guests must be at least 1']
  },
  additionalInfo: {
    type: String,
    trim: true
  },
  availability: {
    type: Boolean,
    default: true
  },
  managerId: {
    type: String,
    required: true
  },
  menuItems: [menuItemSchema],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Index for manager packages lookup
packageSchema.index({ managerId: 1 });

module.exports = mongoose.model('Package', packageSchema);
