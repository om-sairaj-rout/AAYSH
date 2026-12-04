const {
  ALL_SECTION_KEYS,
  ADMIN_ONLY_SECTION_KEYS,
  PERMISSION_SECTIONS,
  GRANULAR_LEGACY_PARENT,
  LEGACY_SECTION_KEYS,
  LEGACY_TO_GRANULAR_CHILDREN,
} = require("../constants/permissions");

const normalizePermissionEntry = (entry = {}) => {
  const write = Boolean(entry.write);
  const read = write ? true : Boolean(entry.read);
  return { read, write };
};

const isPermissionObject = (value) =>
  value &&
  typeof value === "object" &&
  ("read" in value || "write" in value);

const isUnrestrictedAdmin = (user) =>
  Boolean(user?.role === "admin" && !user?.permissionsManaged);

const isCompanyOwner = (user) => user?.companyRole === "owner";

const isDelegatedAdmin = (user) =>
  Boolean(user?.role === "admin" && user?.permissionsManaged);

const allowsAdminOnlySections = (options = {}) =>
  Boolean(options.permissionsManaged && options.userRole === "admin");

const applyAdminSectionPolicy = (resolved, options = {}) => {
  if (allowsAdminOnlySections(options)) {
    return resolved;
  }
  ADMIN_ONLY_SECTION_KEYS.forEach((section) => {
    resolved[section] = { read: false, write: false };
  });
  return resolved;
};

const denyAllDefaults = () =>
  ALL_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: false, write: false };
    return acc;
  }, {});

const getFullCompanyOwnerPermissions = () => {
  const resolved = {};
  ALL_SECTION_KEYS.forEach((key) => {
    resolved[key] = ADMIN_ONLY_SECTION_KEYS.includes(key)
      ? { read: false, write: false }
      : { read: true, write: true };
  });
  return resolved;
};

const resolveGranularFromStored = (granularKey, storedPermissions, defaults) => {
  if (isPermissionObject(storedPermissions?.[granularKey])) {
    return normalizePermissionEntry(storedPermissions[granularKey]);
  }

  const legacyParent = GRANULAR_LEGACY_PARENT[granularKey];
  if (legacyParent && isPermissionObject(storedPermissions?.[legacyParent])) {
    return normalizePermissionEntry(storedPermissions[legacyParent]);
  }

  if (
    granularKey === "awbTracking" &&
    isPermissionObject(storedPermissions?.shipments)
  ) {
    return normalizePermissionEntry(storedPermissions.shipments);
  }

  if (
    granularKey === "reversePickup" &&
    isPermissionObject(storedPermissions?.pickup) &&
    !isPermissionObject(storedPermissions?.reversePickup)
  ) {
    return normalizePermissionEntry(storedPermissions.pickup);
  }

  if (
    granularKey === "pickupManagement" &&
    isPermissionObject(storedPermissions?.pickup)
  ) {
    return normalizePermissionEntry(storedPermissions.pickup);
  }

  if (
    granularKey === "teamManagement" &&
    isPermissionObject(storedPermissions?.team)
  ) {
    return normalizePermissionEntry(storedPermissions.team);
  }

  if (
    granularKey === "supportComplaints" &&
    isPermissionObject(storedPermissions?.support)
  ) {
    return normalizePermissionEntry(storedPermissions.support);
  }

  return { ...(defaults[granularKey] || { read: false, write: false }) };
};

const resolvePermissions = (
  companyRole,
  storedPermissions = {},
  options = {}
) => {
  const ownerFlag = options.isOwner ?? companyRole === "owner";

  if (ownerFlag && isUnrestrictedAdmin({ role: options.userRole, permissionsManaged: false })) {
    return getFullManagedAdminPermissions();
  }

  if (ownerFlag && options.userRole === "user") {
    return applyAdminSectionPolicy(getFullCompanyOwnerPermissions(), options);
  }

  if (ownerFlag && options.userRole === "admin" && options.permissionsManaged) {
    return getFullManagedAdminPermissions();
  }

  const defaults = denyAllDefaults();

  const resolved = {};
  ALL_SECTION_KEYS.forEach((section) => {
    resolved[section] = resolveGranularFromStored(
      section,
      storedPermissions,
      defaults
    );
  });

  return applyAdminSectionPolicy(resolved, options);
};

const isAdminOnlySection = (section) =>
  ADMIN_ONLY_SECTION_KEYS.includes(section);

const canAccess = (permissions, section, action = "read") => {
  if (!permissions?.[section]) return false;
  if (action === "write") {
    return Boolean(permissions[section].write) && Boolean(permissions[section].read);
  }
  return Boolean(permissions[section].read);
};

const canManageCompanyUsers = (user) => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;
  if (isCompanyOwner(user)) return true;
  return (
    userCanAccess(user, "teamManagement", "write") ||
    userCanAccess(user, "team", "write")
  );
};

const pathToSection = (pathname = "") => {
  const entries = Object.entries(PERMISSION_SECTIONS);
  for (const [section, meta] of entries) {
    if (
      meta.paths.some(
        (path) => pathname === path || pathname.startsWith(`${path}/`)
      )
    ) {
      return section;
    }
  }
  return null;
};

const sanitizePermissionsInput = (input = {}, options = {}) => {
  const sanitized = {};
  ALL_SECTION_KEYS.forEach((section) => {
    if (input[section]) {
      sanitized[section] = normalizePermissionEntry(input[section]);
    }
  });

  LEGACY_SECTION_KEYS.forEach((legacyKey) => {
    if (!isPermissionObject(input[legacyKey])) return;
    const normalizedLegacy = normalizePermissionEntry(input[legacyKey]);
    const children = LEGACY_TO_GRANULAR_CHILDREN[legacyKey] || [];
    children.forEach((child) => {
      if (!sanitized[child]) {
        sanitized[child] = normalizedLegacy;
      }
    });
  });

  if (options.stripAdminSections) {
    ADMIN_ONLY_SECTION_KEYS.forEach((section) => {
      delete sanitized[section];
    });
  }
  return sanitized;
};

const getFullManagedAdminPermissions = () =>
  ALL_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: true, write: true };
    return acc;
  }, {});

const isAdminCreatingOwnCompanyUser = (actor, companyID) =>
  Boolean(
    isUnrestrictedAdmin(actor) &&
      actor?.companyID &&
      String(actor.companyID).toUpperCase() ===
        String(companyID || "").toUpperCase()
  );

const isLegacyAdminOnlyGroup = (section) => {
  const children = LEGACY_TO_GRANULAR_CHILDREN[section];
  if (!children?.length) return false;
  return children.every((child) => isAdminOnlySection(child));
};

const legacyGroupCanAccess = (user, legacySection, action) => {
  const children = LEGACY_TO_GRANULAR_CHILDREN[legacySection];
  if (!children?.length) return null;
  if (action === "write") {
    return children.some((child) => {
      const entry = user.permissions?.[child];
      return entry && entry.write && entry.read;
    });
  }
  return children.some((child) => Boolean(user.permissions?.[child]?.read));
};

const ownerCanAccessSection = (user, section) => {
  if (user.role === "admin") return true;
  if (isAdminOnlySection(section)) return false;
  if (LEGACY_SECTION_KEYS.includes(section) && isLegacyAdminOnlyGroup(section)) {
    return false;
  }
  return true;
};

const userCanAccess = (user, section, action = "read") => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;

  const granularSection = ALL_SECTION_KEYS.includes(section)
    ? section
    : null;
  const effectiveSection = granularSection || section;

  if (isCompanyOwner(user)) {
    return ownerCanAccessSection(user, effectiveSection);
  }

  if (granularSection && isAdminOnlySection(granularSection)) {
    if (user.role !== "admin") return false;
  } else if (!granularSection && isAdminOnlySection(section) && user.role !== "admin") {
    return false;
  }

  let entry = granularSection
    ? user.permissions?.[granularSection]
    : user.permissions?.[section];

  if (!entry && granularSection) {
    const legacy = GRANULAR_LEGACY_PARENT[granularSection];
    if (legacy) entry = user.permissions?.[legacy];
    if (!entry && granularSection === "awbTracking") {
      entry = user.permissions?.shipments;
    }
  }

  if (!entry && LEGACY_SECTION_KEYS.includes(section)) {
    entry = user.permissions?.[section];
    if (!entry && section === "orders") {
      entry = user.permissions?.shipments;
    }
    if (!entry) {
      const legacyAccess = legacyGroupCanAccess(user, section, action);
      if (legacyAccess !== null) return legacyAccess;
    }
  }

  if (!entry) return false;
  if (action === "write") {
    return Boolean(entry.write) && Boolean(entry.read);
  }
  return Boolean(entry.read);
};

module.exports = {
  resolvePermissions,
  canAccess,
  canManageCompanyUsers,
  pathToSection,
  sanitizePermissionsInput,
  getFullManagedAdminPermissions,
  isAdminCreatingOwnCompanyUser,
  isUnrestrictedAdmin,
  isCompanyOwner,
  isDelegatedAdmin,
  userCanAccess,
  ALL_SECTION_KEYS,
  ADMIN_ONLY_SECTION_KEYS,
  allowsAdminOnlySections,
};