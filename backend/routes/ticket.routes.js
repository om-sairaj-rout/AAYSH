const express = require("express");
const ticketRouter = express.Router();
const { checkAuth, checkPermission } = require("../middlewares/auth.middleware");
const upload = require("../middlewares/upload.middleware");
const createTicket = require("../controllers/ticketControllers/createTicket.controllers");
const getTickets = require("../controllers/ticketControllers/getTickets.controllers");
const getAdminTickets = require("../controllers/ticketControllers/getAdminTickets.controllers");
const updateTicket = require("../controllers/ticketControllers/updateTicket.controllers");
const addTicketMessage = require("../controllers/ticketControllers/addTicketMessage.controllers");
const markTicketRead = require("../controllers/ticketControllers/markTicketRead.controllers");
const {
  getUserTicketUnreadCount,
  getAdminTicketUnreadCount,
} = require("../controllers/ticketControllers/getTicketUnreadCount.controllers");
const getTicketAttachmentUrl = require("../controllers/ticketControllers/getTicketAttachmentUrl.controllers");
const getTicketMessageAttachmentUrl = require("../controllers/ticketControllers/getTicketMessageAttachmentUrl.controllers");

ticketRouter.post(
  "/tickets",
  checkAuth,
  checkPermission("supportComplaints", "write"),
  upload.single("attachment"),
  createTicket
);
ticketRouter.get("/tickets", checkAuth, checkPermission("supportComplaints", "read"), getTickets);
ticketRouter.get(
  "/tickets/unread-count",
  checkAuth,
  checkPermission("supportComplaints", "read"),
  getUserTicketUnreadCount
);
ticketRouter.post(
  "/tickets/:id/messages",
  checkAuth,
  checkPermission("supportComplaints", "write"),
  upload.single("attachment"),
  addTicketMessage
);
ticketRouter.post(
  "/tickets/:id/read",
  checkAuth,
  checkPermission("supportComplaints", "read"),
  markTicketRead
);
ticketRouter.get(
  "/tickets/:id/attachment-url",
  checkAuth,
  checkPermission("supportComplaints", "read"),
  getTicketAttachmentUrl
);
ticketRouter.get(
  "/tickets/:id/messages/:messageIndex/attachment-url",
  checkAuth,
  checkPermission("supportComplaints", "read"),
  getTicketMessageAttachmentUrl
);
ticketRouter.get(
  "/admin/tickets",
  checkAuth,
  checkPermission("ticketManagement", "read"),
  getAdminTickets
);
ticketRouter.get(
  "/admin/tickets/unread-count",
  checkAuth,
  checkPermission("ticketManagement", "read"),
  getAdminTicketUnreadCount
);
ticketRouter.put(
  "/admin/tickets/:id",
  checkAuth,
  checkPermission("ticketManagement", "write"),
  updateTicket
);
ticketRouter.post(
  "/admin/tickets/:id/messages",
  checkAuth,
  checkPermission("ticketManagement", "write"),
  upload.single("attachment"),
  addTicketMessage
);
ticketRouter.post(
  "/admin/tickets/:id/read",
  checkAuth,
  checkPermission("ticketManagement", "read"),
  markTicketRead
);

module.exports = ticketRouter;
