const User = require("../../models/user.model");
const Company = require("../../models/company.model");
const { COMPANY_ROLES } = require("../../constants/permissions");
const {
  canManageCompanyUsers,
  sanitizePermissionsInput,
  isUnrestrictedAdmin,
  isCompanyOwner,
} = require("../../utils/permissions");
const { mapUserResponse } = require("../../utils/companyUsers");

const assertCanManageTargetCompany = (req, companyID) => {
  if (isUnrestrictedAdmin(req.user)) return true;
  if (req.user.companyID !== companyID) return false;
  if (isCompanyOwner(req.user)) return true;
  return canManageCompanyUsers(req.user);
};

const updateCompanyUser = async (req, res) => {
  try {
    const { companyID, userId } = req.params;
    const { fullName, companyRole, isOwner, permissions, showWeight } = req.body;

    if (!assertCanManageTargetCompany(req, companyID)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to update users for this company",
      });
    }

    const user = await User.findOne({ _id: userId, companyID });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found in this company",
      });
    }

    const editingSelf = user._id.toString() === req.user.id;
    if (editingSelf && !isUnrestrictedAdmin(req.user)) {
      if (
        companyRole !== undefined ||
        isOwner !== undefined ||
        permissions !== undefined
      ) {
        return res.status(403).json({
          message: "You cannot change your own role or permissions",
        });
      }
    }

    if (user.companyRole === "owner" && !isUnrestrictedAdmin(req.user)) {
      if (companyRole && companyRole !== "owner") {
        return res.status(400).json({
          message: "Cannot change the company owner role from Team Management",
        });
      }
      if (isOwner === false) {
        return res.status(400).json({
          message: "Cannot remove owner status from the company owner",
        });
      }
    }

    if (fullName !== undefined) user.fullName = fullName;
    if (showWeight !== undefined) user.showWeight = showWeight;

    let nextRole = user.companyRole;
    if (isOwner) {
      if (!isUnrestrictedAdmin(req.user)) {
        return res.status(403).json({
          message: "Only the platform administrator can assign company ownership",
        });
      }
      nextRole = "owner";
    } else if (companyRole) {
      if (!COMPANY_ROLES.includes(companyRole)) {
        return res.status(400).json({ message: "Invalid company role" });
      }
      if (user.companyRole === "owner" && companyRole !== "owner") {
        return res.status(400).json({
          message: "Transfer ownership before changing the owner role",
        });
      }
      nextRole = companyRole;
    }

    if (nextRole === "owner" && user.companyRole !== "owner") {
      const ownerExists = await User.exists({
        companyID,
        companyRole: "owner",
        _id: { $ne: user._id },
      });
      if (ownerExists) {
        return res.status(400).json({
          message: "This company already has an owner",
        });
      }
    }

    user.companyRole = nextRole;

    const allowsAdminSections =
      user.role === "admin" && user.permissionsManaged;

    if (nextRole === "owner") {
      user.permissions = {};
    } else if (permissions !== undefined) {
      user.permissions = sanitizePermissionsInput(permissions, {
        stripAdminSections: !allowsAdminSections,
      });
    }

    await user.save();

    if (nextRole === "owner") {
      await Company.findOneAndUpdate({ companyID }, { ownerId: user._id });
    }

    return res.status(200).json({
      success: true,
      message: "User updated successfully",
      user: mapUserResponse(user.toObject()),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = updateCompanyUser;