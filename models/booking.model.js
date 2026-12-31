const { ObjectId } = require('mongodb');

function Booking(data = {}) {
  this.packageId = data.packageId;
  this.customerId = data.customerId;
  this.eventType = data.eventType || '';
  this.eventDate = data.eventDate; // Date object
  this.location = data.location || '';
  this.guests = data.guests || 0;
  this.specialRequests = data.specialRequests || '';
  this.totalAmount = data.totalAmount; // Calculated server-side
  this.status = data.status || 'Pending';
  this.paymentStatus = data.paymentStatus || 'Pending';
  this.packageSnapshot = data.packageSnapshot || {};
  this.priceSnapshot = data.priceSnapshot || {};
  this.menuSnapshot = data.menuSnapshot || {};
  this.createdAt = data.createdAt || new Date();
  this.updatedAt = data.updatedAt || new Date();
}

// Compare event date with current time in Asia/Dhaka timezone
Booking.prototype.isEventDateFuture = function() {
  const dhakaTime = new Date(this.eventDate.getTime() + 6 * 60 * 60 * 1000); // UTC+6
  const now = new Date();
  return dhakaTime > now;
};

// Check if booking can be cancelled (only Pending status)
Booking.prototype.canCancel = function() {
  return this.status === 'Pending';
};

module.exports = Booking;