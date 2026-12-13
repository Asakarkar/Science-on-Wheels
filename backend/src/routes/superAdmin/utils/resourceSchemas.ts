import { z } from "zod";

const dateInput = z.union([z.string().min(1), z.date()]).transform((v) => new Date(v));
const nullableDateInput = z
  .union([z.string().min(1), z.date()])
  .transform((v) => new Date(v))
  .nullable()
  .optional();

export const createResourceSchemas: Record<string, z.ZodType<Record<string, any>>> = {
  states: z.object({
    name: z.string().trim().min(1),
    code: z.string().trim().min(1),
  }).strip(),

  regions: z.object({
    name: z.string().trim().min(1),
    stateId: z.string().min(1),
  }).strip(),

  districts: z.object({
    name: z.string().trim().min(1),
    regionId: z.string().min(1),
  }).strip(),

  blocks: z.object({
    name: z.string().trim().min(1),
    districtId: z.string().min(1),
  }).strip(),

  users: z.object({
    email: z.string().trim().email(),
    password: z.string().min(6),
    name: z.string().trim().optional(),
    fullName: z.string().trim().nullable().optional(),
    phone: z.string().trim().nullable().optional(),
    regionId: z.string().nullable().optional(),
    districtId: z.string().nullable().optional(),
    avatarUrl: z.string().nullable().optional(),
    roleEnum: z.enum(["SUPER_ADMIN", "REGIONAL_ADMIN", "SCIENCE_COMMUNICATOR", "TEACHER", "STUDENT"]).optional(),
    status: z.string().optional(),
    isActive: z.boolean().optional(),
  }).strip(),

  roles: z.object({
    name: z.string().trim().min(1),
    description: z.string().nullable().optional(),
  }).strip(),

  permissions: z.object({
    key: z.string().trim().min(1),
    description: z.string().nullable().optional(),
  }).strip(),

  labs: z.object({
    busCode: z.string().trim().nullable().optional(),
    registrationNumber: z.string().trim().min(1),
    regionId: z.string().min(1),
    driverId: z.string().nullable().optional(),
    seatingCapacity: z.coerce.number().int().min(1).optional(),
    status: z.enum(["AVAILABLE", "ON_ROUTE", "AT_SCHOOL", "UNDER_MAINTENANCE", "EMERGENCY"]).optional(),
    currentLat: z.coerce.number().nullable().optional(),
    currentLng: z.coerce.number().nullable().optional(),
    insuranceExpiry: nullableDateInput,
    fitnessExpiry: nullableDateInput,
    serviceDate: nullableDateInput,
  }).strip(),

  maintenance: z.object({
    busId: z.string().min(1, "busId is required"),
    serviceType: z.enum(["ENGINE_OIL", "TYRE_REPLACEMENT", "BRAKE_CHECK", "LAB_EQUIPMENT_CALIBRATION", "GENERAL_SERVICING", "EMERGENCY_REPAIR"]).optional(),
    costAmount: z.coerce.number().min(0),
    serviceDate: dateInput,
    nextDueDate: dateInput,
    remarks: z.string().nullable().optional(),
  }).strip(),

  schools: z.object({
    name: z.string().trim().min(1),
    udiseCode: z.string().trim().optional(),
    address: z.string().trim().min(1),
    regionId: z.string().min(1),
    districtId: z.string().optional(),
    blockId: z.string().optional(),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    locationSource: z.string().nullable().optional(),
    locationVerified: z.boolean().optional(),
    principalName: z.string().nullable().optional(),
    contactPhone: z.string().trim().min(1),
    totalStudents: z.coerce.number().int().min(0),
    hasScienceLab: z.boolean().optional(),
    hasElectricity: z.boolean().optional(),
    hasInternet: z.boolean().optional(),
    priorityScore: z.coerce.number().optional(),
    priorityCategory: z.enum(["HIGH_OUTREACH", "MEDIUM_PRIORITY", "STANDARD", "LOW"]).optional(),
  }).strip(),

  registrations: z.object({
    schoolId: z.string().min(1),
    preferredDate: dateInput,
    alternativeDate: nullableDateInput,
    expectedStudentCount: z.coerce.number().int().min(1),
    topicsRequested: z.array(z.string()).optional(),
    status: z.string().optional(),
    remarks: z.string().nullable().optional(),
  }).strip(),

  experiments: z.object({
    title: z.string().trim().min(1),
    subject: z.string().trim().min(1),
    targetGradeRange: z.string().trim().min(1),
    durationMinutes: z.coerce.number().int().min(1),
    difficultyLevel: z.string().trim().min(1),
    description: z.string().min(1),
    safetyInstructions: z.string().min(1),
    riskLevel: z.enum(["LOW", "MODERATE", "HIGH"]).optional(),
  }).strip(),

  equipment: z.object({
    assetTag: z.string().trim().min(1),
    name: z.string().trim().min(1),
    category: z.string().trim().min(1),
    status: z.enum(["AVAILABLE", "ASSIGNED_TO_BUS", "IN_MAINTENANCE", "DAMAGED", "MISSING"]).optional(),
    busId: z.string().nullable().optional(),
    storageUnit: z.string().nullable().optional(),
    purchaseDate: dateInput,
    cost: z.coerce.number().min(0),
    equipmentMasterId: z.string().nullable().optional(),
  }).strip(),

  consumables: z.object({
    name: z.string().trim().min(1),
    category: z.string().trim().min(1),
    currentStock: z.coerce.number().int().min(0),
    minimumStock: z.coerce.number().int().min(0),
    unitMetric: z.string().trim().min(1),
    expiryDate: nullableDateInput,
  }).strip(),

  events: z.object({
    eventCode: z.string().trim().min(1),
    schoolId: z.string().min(1),
    busId: z.string().min(1),
    eventDate: dateInput,
    startTime: z.string().min(1),
    endTime: z.string().min(1),
    expectedStudentCount: z.coerce.number().int().min(0),
    status: z.enum(["SCHEDULED", "READINESS_VERIFIED", "IN_TRANSIT", "ON_SITE", "COMPLETED", "CANCELLED"]).optional(),
    readinessPercentage: z.coerce.number().min(0).max(100).optional(),
  }).strip(),

  routes: z.object({
    routeCode: z.string().trim().min(1),
    routeName: z.string().trim().min(1),
    regionId: z.string().nullable().optional(),
    status: z.enum(["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"]).optional(),
    startLocation: z.string().min(1),
    endLocation: z.string().min(1),
    totalDistanceKm: z.coerce.number().min(0).optional(),
    estimatedDurationMinutes: z.coerce.number().int().min(0).optional(),
    waypointsJson: z.any().optional(),
    routeGeometryJson: z.any().optional(),
    optimizationScore: z.coerce.number().nullable().optional(),
  }).strip(),

  trips: z.object({
    tripCode: z.string().trim().min(1),
    routeId: z.string().min(1),
    busId: z.string().min(1),
    driverId: z.string().min(1),
    status: z.enum(["PLANNED", "IN_PROGRESS", "PAUSED", "COMPLETED", "CANCELLED"]).optional(),
    scheduledDate: dateInput,
    startedAt: nullableDateInput,
    completedAt: nullableDateInput,
    notes: z.string().nullable().optional(),
  }).strip(),

  procurement: z.object({
    itemName: z.string().trim().min(1),
    quantity: z.coerce.number().int().min(1),
    estimatedCost: z.coerce.number().min(0),
    requestedById: z.string().min(1),
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "FULFILLED"]).optional(),
  }).strip(),

  expenses: z.object({
    category: z.enum(["FUEL", "TOLL", "REPAIR", "MAINTENANCE", "MISC"]).optional(),
    amount: z.coerce.number().min(0),
    expenseDate: dateInput,
    receiptUrl: z.string().nullable().optional(),
    description: z.string().min(1),
    submittedById: z.string().min(1),
  }).strip(),

  announcements: z.object({
    title: z.string().trim().min(1),
    content: z.string().min(1),
    targetRoles: z.array(z.enum(["SUPER_ADMIN", "REGIONAL_ADMIN", "SCIENCE_COMMUNICATOR", "TEACHER", "STUDENT"])).optional(),
    publishedAt: nullableDateInput,
  }).strip(),

  students: z.object({
    userId: z.string().nullable().optional(),
    schoolId: z.string().min(1),
    name: z.string().trim().min(1),
    gradeClass: z.string().trim().min(1),
    section: z.string().nullable().optional(),
    rollNumber: z.string().nullable().optional(),
    totalPoints: z.coerce.number().int().min(0).optional(),
  }).strip(),

  teachers: z.object({
    userId: z.string().min(1),
    schoolId: z.string().min(1),
    subjectTaught: z.string().trim().min(1),
    phone: z.string().trim().min(1),
  }).strip(),

  gpsDevices: z.object({
    imeiNumber: z.string().trim().min(1),
    busId: z.string().nullable().optional(),
    providerName: z.string().optional(),
    status: z.enum(["ACTIVE", "INACTIVE", "FAULTY"]).optional(),
    installedAt: nullableDateInput,
    lastSeenAt: nullableDateInput,
  }).strip(),

  systemConfig: z.object({
    key: z.string().trim().min(1),
    value: z.string(),
    description: z.string().nullable().optional(),
  }).strip(),

  equipmentMasters: z.object({
    name: z.string().trim().min(1),
    category: z.string().trim().min(1),
    unit: z.string().optional(),
    trackable: z.boolean().optional(),
    qrRequired: z.boolean().optional(),
    minimumStock: z.coerce.number().int().min(0).optional(),
    description: z.string().nullable().optional(),
    isActive: z.boolean().optional(),
  }).strip(),

  curriculumNodes: z.object({
    name: z.string().trim().min(1),
    type: z.enum(["SUBJECT", "GRADE", "TOPIC", "EXPERIMENT"]),
    parentId: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    orderIndex: z.coerce.number().int().optional(),
    isActive: z.boolean().optional(),
  }).strip(),

  operationalIssues: z.object({
    category: z.enum(["EQUIPMENT", "INVENTORY", "VEHICLE", "SAFETY", "TECHNICAL", "SCHOOL_VISIT", "OTHER"]),
    description: z.string().min(1),
    location: z.string().nullable().optional(),
    evidenceUrl: z.string().nullable().optional(),
    status: z.enum(["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
    assignedResolverId: z.string().nullable().optional(),
    resolution: z.string().nullable().optional(),
    reportedById: z.string().min(1),
    regionId: z.string().nullable().optional(),
    busId: z.string().nullable().optional(),
    schoolId: z.string().nullable().optional(),
    eventId: z.string().nullable().optional(),
  }).strip(),

  inventoryTransactions: z.object({
    consumableId: z.string().min(1),
    busId: z.string().nullable().optional(),
    quantity: z.coerce.number().int().min(1),
    type: z.enum(["RECEIPT", "ISSUE", "RETURN", "CONSUMPTION", "DAMAGE", "LOSS", "TRANSFER", "ADJUSTMENT"]),
    referenceType: z.string().nullable().optional(),
    referenceId: z.string().nullable().optional(),
    performedById: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }).strip(),
};

export const updateResourceSchemas: Record<string, z.ZodType<Record<string, any>>> = {
  ...Object.fromEntries(
    Object.entries(createResourceSchemas).map(([key, schema]) => {
      if (schema instanceof z.ZodObject) {
        return [key, schema.partial().strip()];
      }
      return [key, schema];
    })
  ),
  users: z.object({
    email: z.string().trim().email().optional(),
    password: z.string().min(6).optional(),
    name: z.string().trim().optional(),
    fullName: z.string().trim().nullable().optional(),
    phone: z.string().trim().nullable().optional(),
    regionId: z.string().nullable().optional(),
    districtId: z.string().nullable().optional(),
    avatarUrl: z.string().nullable().optional(),
    roleEnum: z.enum(["SUPER_ADMIN", "REGIONAL_ADMIN", "SCIENCE_COMMUNICATOR", "TEACHER", "STUDENT"]).optional(),
    status: z.string().optional(),
    isActive: z.boolean().optional(),
  }).strip(),
};
