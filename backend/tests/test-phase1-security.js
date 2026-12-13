const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { app } = require(path.resolve(__dirname, "../dist/src/app"));
const { prisma } = require(path.resolve(__dirname, "../dist/src/lib/prisma"));
const { hashPassword } = require(path.resolve(__dirname, "../dist/src/lib/password"));

let activePort = 0;
let serverInstance = null;

function request(options, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: activePort,
        ...options,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          let json = data;
          try {
            json = JSON.parse(data);
          } catch {
            // raw text (e.g. CSV)
          }
          resolve({ statusCode: res.statusCode, headers: res.headers, data: json, raw: data });
        });
      }
    );
    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

async function login(email, password) {
  const res = await request(
    {
      path: "/api/auth/login",
      method: "POST",
      headers: { "Content-Type": "application/json" },
    },
    { email, password }
  );
  if (res.statusCode !== 200 || !res.data?.accessToken) {
    throw new Error(`Login failed for ${email}: ${res.statusCode} ${JSON.stringify(res.data)}`);
  }
  return res.data.accessToken;
}

async function runPhase1Tests() {
  console.log("=================================================");
  console.log("PHASE 1 SECURITY & DATA INTEGRITY TEST SUITE");
  console.log("=================================================\n");

  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, resolve));
  activePort = serverInstance.address().port;

  let passed = 0;
  let total = 0;
  const cleanup = {
    auditIds: [],
    txIds: [],
    equipmentIds: [],
    consumableIds: [],
    maintenanceIds: [],
    schoolIds: [],
    busIds: [],
    userIds: [],
    blockIds: [],
    districtIds: [],
    regionIds: [],
  };

  function assert(name, condition, details = "") {
    total++;
    if (condition) {
      passed++;
      console.log(`[PASS] ${name}`);
    } else {
      console.error(`[FAIL] ${name}${details ? ` — ${details}` : ""}`);
    }
  }

  try {
    const state = await prisma.state.findFirst();
    if (!state) throw new Error("No State found in DB");

    const superRole = await prisma.role.findUniqueOrThrow({ where: { name: "SUPER_ADMIN" } });
    const regRole = await prisma.role.findUniqueOrThrow({ where: { name: "REGIONAL_ADMIN" } });
    const suffix = crypto.randomUUID().slice(0, 8);
    const pwdHash = await hashPassword("Phase1Audit@1234");

    const superAdminUser = await prisma.user.create({
      data: {
        id: `usr-sa-${suffix}`,
        email: `super-audit-${suffix}@test.local`,
        name: "Phase1 Super Admin",
        passwordHash: pwdHash,
        roleEnum: "SUPER_ADMIN",
        roleId: superRole.id,
        isActive: true,
        status: "ACTIVE",
      },
    });
    cleanup.userIds.push(superAdminUser.id);
    const superToken = await login(superAdminUser.email, "Phase1Audit@1234");

    // Create two isolated regions, districts, buses, equipment, consumables, and regional admins
    const regionA = await prisma.region.create({
      data: { id: `reg-a-${suffix}`, name: `Audit Region A ${suffix}`, stateId: state.id },
    });
    const regionB = await prisma.region.create({
      data: { id: `reg-b-${suffix}`, name: `Audit Region B ${suffix}`, stateId: state.id },
    });
    cleanup.regionIds.push(regionA.id, regionB.id);

    const adminA = await prisma.user.create({
      data: {
        id: `usr-a-${suffix}`,
        email: `reg-a-${suffix}@test.local`,
        name: "Regional Admin A",
        passwordHash: pwdHash,
        roleEnum: "REGIONAL_ADMIN",
        roleId: regRole.id,
        regionId: regionA.id,
        isActive: true,
        status: "ACTIVE",
      },
    });
    const adminB = await prisma.user.create({
      data: {
        id: `usr-b-${suffix}`,
        email: `reg-b-${suffix}@test.local`,
        name: "Regional Admin B",
        passwordHash: pwdHash,
        roleEnum: "REGIONAL_ADMIN",
        roleId: regRole.id,
        regionId: regionB.id,
        isActive: true,
        status: "ACTIVE",
      },
    });
    cleanup.userIds.push(adminA.id, adminB.id);

    const busA = await prisma.bus.create({
      data: {
        id: `bus-a-${suffix}`,
        busCode: `BUS-A-${suffix}`,
        registrationNumber: `MH-A-${suffix}`,
        regionId: regionA.id,
        insuranceExpiry: new Date(Date.now() + 86400000 * 365),
        fitnessExpiry: new Date(Date.now() + 86400000 * 365),
      },
    });
    const busB = await prisma.bus.create({
      data: {
        id: `bus-b-${suffix}`,
        busCode: `BUS-B-${suffix}`,
        registrationNumber: `MH-B-${suffix}`,
        regionId: regionB.id,
        insuranceExpiry: new Date(Date.now() + 86400000 * 365),
        fitnessExpiry: new Date(Date.now() + 86400000 * 365),
      },
    });
    cleanup.busIds.push(busA.id, busB.id);

    const eqB = await prisma.equipment.create({
      data: {
        id: `eq-b-${suffix}`,
        assetTag: `TAG-B-${suffix}`,
        name: `Region B Microscope ${suffix}`,
        category: "Biology",
        status: "ASSIGNED_TO_BUS",
        busId: busB.id,
        storageUnit: `Bus ${busB.busCode}`,
        purchaseDate: new Date(),
        cost: 1200,
      },
    });
    cleanup.equipmentIds.push(eqB.id);

    const conB = await prisma.consumable.create({
      data: {
        id: `con-b-${suffix}`,
        name: `Region B Reagent ${suffix}`,
        category: "Chemistry",
        currentStock: 50,
        minimumStock: 10,
        unitMetric: "bottles",
      },
    });
    cleanup.consumableIds.push(conB.id);
    await prisma.inventoryTransaction.create({
      data: {
        consumableId: conB.id,
        busId: busB.id,
        quantity: 50,
        type: "RECEIPT",
        notes: "Seeded for Region B",
      },
    });

    const auditB = await prisma.auditLog.create({
      data: {
        actorUserId: adminB.id,
        action: `REGION_B_SECRET_ACTION_${suffix}`,
        entity: "Bus",
        entityId: busB.id,
      },
    });
    cleanup.auditIds.push(auditB.id);

    // Additional fixtures for Phase 1.1 verification
    const distA = await prisma.district.create({
      data: { id: `dist-a-${suffix}`, name: `Dist A ${suffix}`, regionId: regionA.id },
    });
    const distB = await prisma.district.create({
      data: { id: `dist-b-${suffix}`, name: `Dist B ${suffix}`, regionId: regionB.id },
    });
    cleanup.districtIds.push(distA.id, distB.id);

    const blockA = await prisma.block.create({
      data: { id: `blk-a-${suffix}`, name: `Block A ${suffix}`, districtId: distA.id },
    });
    const blockB = await prisma.block.create({
      data: { id: `blk-b-${suffix}`, name: `Block B ${suffix}`, districtId: distB.id },
    });
    cleanup.blockIds.push(blockA.id, blockB.id);

    const schoolA = await prisma.school.create({
      data: {
        id: `sch-a-${suffix}`,
        udiseCode: `UD-A-${suffix}`,
        name: `=SUM(A1:A2) School A ${suffix}`,
        address: "123 Test St",
        regionId: regionA.id,
        districtId: distA.id,
        blockId: blockA.id,
        latitude: 19.0,
        longitude: 72.8,
        contactPhone: "9999999999",
        totalStudents: 100,
      },
    });
    const schoolB = await prisma.school.create({
      data: {
        id: `sch-b-${suffix}`,
        udiseCode: `UD-B-${suffix}`,
        name: `Region B School ${suffix}`,
        address: "456 Test St",
        regionId: regionB.id,
        districtId: distB.id,
        blockId: blockB.id,
        latitude: 19.1,
        longitude: 72.9,
        contactPhone: "8888888888",
        totalStudents: 120,
      },
    });
    cleanup.schoolIds.push(schoolA.id, schoolB.id);

    // Region B SCHOOL_ALLOCATION transaction
    const txSchoolAllocB = await prisma.inventoryTransaction.create({
      data: {
        id: `tx-sa-b-${suffix}`,
        consumableId: conB.id,
        busId: busB.id,
        quantity: 5,
        type: "TRANSFER",
        referenceType: "SCHOOL_ALLOCATION",
        referenceId: schoolB.id,
        notes: JSON.stringify({ schoolName: schoolB.name, itemType: "CONSUMABLE" }),
      },
    });
    cleanup.txIds.push(txSchoolAllocB.id);

    // Central-transfer equipment (null busId, Regional Depot (regionName)) for Region A and legacy unowned equipment
    const eqCentralA = await prisma.equipment.create({
      data: {
        id: `eq-ca-${suffix}`,
        assetTag: `TAG-CA-${suffix}`,
        name: `Central Transfer Eq A ${suffix}`,
        category: "Physics",
        status: "AVAILABLE",
        busId: null,
        storageUnit: `Regional Depot (${regionA.name})`,
        purchaseDate: new Date(),
        cost: 900,
      },
    });
    const eqLegacyUnowned = await prisma.equipment.create({
      data: {
        id: `eq-leg-${suffix}`,
        assetTag: `TAG-LEG-${suffix}`,
        name: `Legacy Unowned Eq ${suffix}`,
        category: "Physics",
        status: "AVAILABLE",
        busId: null,
        storageUnit: "Regional Depot",
        purchaseDate: new Date(),
        cost: 500,
      },
    });
    cleanup.equipmentIds.push(eqCentralA.id, eqLegacyUnowned.id);

    const tokenA = await login(adminA.email, "Phase1Audit@1234");
    const tokenB = await login(adminB.email, "Phase1Audit@1234");

    // 1. Cross-region access denial: activity feed
    const activityRes = await request({
      path: "/api/regional-admin/activity",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const activityRows = Array.isArray(activityRes.data?.rows) ? activityRes.data.rows : [];
    assert(
      "1. Cross-region activity log leak blocked",
      activityRes.statusCode === 200 && !activityRows.some((r) => r.id === auditB.id),
      `status=${activityRes.statusCode}`
    );

    // 2. Unauthorized CSV exports scoped to caller's region
    const csvActivity = await request({
      path: "/api/regional-admin/reports/activity.csv",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(
      "2a. Regional activity CSV export excludes other region logs",
      csvActivity.statusCode === 200 && !String(csvActivity.raw).includes(`REGION_B_SECRET_ACTION_${suffix}`)
    );

    const csvEquipment = await request({
      path: "/api/regional-admin/reports/equipment.csv",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(
      "2b. Regional equipment CSV export excludes other region equipment",
      csvEquipment.statusCode === 200 && !String(csvEquipment.raw).includes(`TAG-B-${suffix}`)
    );

    // 3. Cross-region mutations denied
    const patchForeignEq = await request(
      {
        path: `/api/regional-admin/equipment/${eqB.id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { name: "Hacked Equipment" }
    );
    assert(
      "3a. Cross-region PATCH /equipment/:id denied",
      patchForeignEq.statusCode === 403 || patchForeignEq.statusCode === 404,
      `status=${patchForeignEq.statusCode}`
    );

    const patchForeignCon = await request(
      {
        path: `/api/regional-admin/consumables/${conB.id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { currentStock: 999 }
    );
    assert(
      "3b. Cross-region PATCH /consumables/:id denied",
      patchForeignCon.statusCode === 403 || patchForeignCon.statusCode === 404,
      `status=${patchForeignCon.statusCode}`
    );

    const createEqForeignBus = await request(
      {
        path: "/api/regional-admin/equipment",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { assetTag: `TAG-X-${suffix}`, name: "Cross Bus Eq", category: "Physics", busId: busB.id }
    );
    assert(
      "3c. Cross-region POST /equipment with foreign busId denied",
      createEqForeignBus.statusCode === 403,
      `status=${createEqForeignBus.statusCode}`
    );

    const createIssueForeignBus = await request(
      {
        path: "/api/regional-admin/issues",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { category: "VEHICLE", description: "Cross region issue", busId: busB.id }
    );
    assert(
      "3d. Cross-region POST /issues with foreign busId denied",
      createIssueForeignBus.statusCode === 403,
      `status=${createIssueForeignBus.statusCode}`
    );

    // 4. Super Admin CRUD validation & mass-assignment protection
    const invalidCrud = await request(
      {
        path: "/api/super-admin/resource/users",
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
      },
      { email: "not-an-email", password: "123" }
    );
    assert(
      "4a. Invalid CRUD payload rejected with 400",
      invalidCrud.statusCode === 400,
      `status=${invalidCrud.statusCode}`
    );

    const massAssignEq = await request(
      {
        path: "/api/super-admin/resource/equipment",
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
      },
      {
        id: "attacker-forced-id",
        assetTag: `TAG-SA-${suffix}`,
        name: "Valid Microscope",
        category: "Biology",
        busId: busA.id,
        purchaseDate: new Date().toISOString(),
        cost: 2500,
        maliciousExtraField: "should-be-stripped",
      }
    );
    if (massAssignEq.data?.id) cleanup.equipmentIds.push(massAssignEq.data.id);

    assert(
      "4b. Mass assignment strips forced id and unknown fields",
      massAssignEq.statusCode === 201 &&
        massAssignEq.data?.id !== "attacker-forced-id" &&
        massAssignEq.data?.maliciousExtraField === undefined,
      `status=${massAssignEq.statusCode}`
    );

    // 5. Resource creation involving busId preserves busId
    assert(
      "5a. Equipment created via CRUD preserves busId",
      massAssignEq.statusCode === 201 && massAssignEq.data?.busId === busA.id,
      `busId=${massAssignEq.data?.busId}`
    );

    const maintRes = await request(
      {
        path: "/api/super-admin/resource/maintenance",
        method: "POST",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
      },
      {
        busId: busA.id,
        serviceType: "GENERAL_SERVICING",
        costAmount: 1500,
        serviceDate: new Date().toISOString(),
        nextDueDate: new Date(Date.now() + 86400000 * 90).toISOString(),
        remarks: "Phase 1 test",
      }
    );
    if (maintRes.data?.id) cleanup.maintenanceIds.push(maintRes.data.id);
    assert(
      "5b. Maintenance record created via CRUD preserves busId",
      maintRes.statusCode === 201 && maintRes.data?.busId === busA.id,
      `status=${maintRes.statusCode}`
    );

    // 6. Backup endpoint returns 501 Not Implemented (no fake snapshot)
    const backupRes = await request({
      path: "/api/super-admin/settings/backup",
      method: "POST",
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert(
      "6. Backup endpoint returns 501 and implemented: false",
      backupRes.statusCode === 501 && backupRes.data?.implemented === false && !backupRes.data?.snapshot,
      `status=${backupRes.statusCode}`
    );

    // 7. Phase 1.1: Cross-region SCHOOL_ALLOCATION access denied
    const allocsRes = await request({
      path: "/api/regional-admin/inventory/allocations",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const allocRows = Array.isArray(allocsRes.data?.rows) ? allocsRes.data.rows : [];
    assert(
      "7a. GET /inventory/allocations excludes other region SCHOOL_ALLOCATION",
      allocsRes.statusCode === 200 && !allocRows.some((r) => r.id === txSchoolAllocB.id),
      `status=${allocsRes.statusCode}`
    );

    const reportDataRes = await request({
      path: "/api/regional-admin/reports/data",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const reportAllocs = Array.isArray(reportDataRes.data?.allocations) ? reportDataRes.data.allocations : [];
    assert(
      "7b. GET /reports/data excludes other region SCHOOL_ALLOCATION",
      reportDataRes.statusCode === 200 && !reportAllocs.some((r) => r.id === txSchoolAllocB.id),
      `status=${reportDataRes.statusCode}`
    );

    // 8. Phase 1.1: Staff roleEnum override blocked
    const staffOverrideRes = await request({
      path: "/api/regional-admin/staff?roleEnum=REGIONAL_ADMIN",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const staffRows = Array.isArray(staffOverrideRes.data?.rows) ? staffOverrideRes.data.rows : [];
    assert(
      "8. GET /staff?roleEnum=REGIONAL_ADMIN cannot list regional admins",
      staffOverrideRes.statusCode === 200 && !staffRows.some((u) => u.roleEnum === "REGIONAL_ADMIN"),
      `count=${staffRows.length}`
    );

    // 9. Phase 1.1: Central-transfer equipment visible, legacy unowned equipment denied
    const eqListRes = await request({
      path: "/api/regional-admin/equipment",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const eqRows = Array.isArray(eqListRes.data?.rows) ? eqListRes.data.rows : [];
    assert(
      "9a. Central-transfer equipment (Regional Depot (regionName)) is visible to its region",
      eqListRes.statusCode === 200 && eqRows.some((e) => e.id === eqCentralA.id),
      `status=${eqListRes.statusCode}`
    );
    assert(
      "9b. Legacy unowned equipment (null busId, generic Regional Depot) is not leaked",
      eqListRes.statusCode === 200 && !eqRows.some((e) => e.id === eqLegacyUnowned.id)
    );

    const patchLegacyRes = await request(
      {
        path: `/api/regional-admin/equipment/${eqLegacyUnowned.id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { name: "Claimed Legacy Eq" }
    );
    assert(
      "9c. Legacy unowned equipment mutation denied with 403",
      patchLegacyRes.statusCode === 403,
      `status=${patchLegacyRes.statusCode}`
    );

    // 10. Phase 1.1: storageUnit spoofing blocked
    const spoofStorageRes = await request(
      {
        path: `/api/regional-admin/equipment/${eqCentralA.id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { storageUnit: `Regional Depot (${regionB.id})` }
    );
    assert(
      "10. PATCH /equipment/:id ignores/blocks storageUnit spoofing",
      spoofStorageRes.statusCode === 200 && spoofStorageRes.data?.storageUnit === `Regional Depot (${regionA.name})`,
      `storageUnit=${spoofStorageRes.data?.storageUnit}`
    );

    // 11. Phase 1.1: Foreign consumable allocation denied
    const allocForeignConRes = await request(
      {
        path: "/api/regional-admin/inventory/allocate-school",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      {
        schoolId: schoolA.id,
        busId: busA.id,
        itemType: "CONSUMABLE",
        consumableId: conB.id,
        quantity: 2,
      }
    );
    assert(
      "11. POST /inventory/allocate-school with foreign consumableId denied with 403",
      allocForeignConRes.statusCode === 403,
      `status=${allocForeignConRes.statusCode}`
    );

    // 12. Phase 1.1: CSV formula injection neutralized
    const csvSchools = await request({
      path: "/api/regional-admin/reports/schools.csv",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert(
      "12. Regional schools CSV export neutralizes leading '=' formula",
      csvSchools.statusCode === 200 &&
        String(csvSchools.raw).includes(`"'=SUM(A1:A2) School A ${suffix}"`),
      `raw=${String(csvSchools.raw).slice(0, 120)}`
    );

    // 13. Phase 1.1: Foreign schoolId in POST /issues denied
    const issueForeignSchool = await request(
      {
        path: "/api/regional-admin/issues",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      { category: "SCHOOL_VISIT", description: "Foreign school issue", schoolId: schoolB.id }
    );
    assert(
      "13. POST /issues with foreign schoolId denied with 403",
      issueForeignSchool.statusCode === 403,
      `status=${issueForeignSchool.statusCode}`
    );

    // 14. Phase 1.2: Region B cannot see Region A's central-transfer equipment
    const eqListBRes = await request({
      path: "/api/regional-admin/equipment",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const eqRowsB = Array.isArray(eqListBRes.data?.rows) ? eqListBRes.data.rows : [];
    assert(
      "14. Region B cannot see Region A's central-transfer equipment",
      eqListBRes.statusCode === 200 && !eqRowsB.some((e) => e.id === eqCentralA.id),
      `status=${eqListBRes.statusCode}`
    );

    // 15. Phase 1.2: Central-transfer receive workflow end-to-end + overview parity
    const eqTransferA = await prisma.equipment.create({
      data: {
        id: `eq-tr-a-${suffix}`,
        assetTag: `TAG-TRA-${suffix}`,
        name: `Dispatched Eq A ${suffix}`,
        category: "Chemistry",
        status: "AVAILABLE",
        busId: null,
        storageUnit: "In-Transit",
        purchaseDate: new Date(),
        cost: 1500,
      },
    });
    cleanup.equipmentIds.push(eqTransferA.id);

    const txDispatchA = await prisma.inventoryTransaction.create({
      data: {
        id: `tx-disp-a-${suffix}`,
        consumableId: conB.id,
        quantity: 1,
        type: "TRANSFER",
        referenceType: "ALLOCATION_DISPATCHED",
        referenceId: regionA.id,
        notes: JSON.stringify({
          allocationNumber: `ALC-T-${suffix}`,
          itemType: "EQUIPMENT",
          equipmentId: eqTransferA.id,
          equipmentName: eqTransferA.name,
          assetTag: eqTransferA.assetTag,
        }),
      },
    });
    cleanup.txIds.push(txDispatchA.id);

    const receiveRes = await request({
      path: `/api/regional-admin/inventory/central-transfers/${txDispatchA.id}/receive`,
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const eqAfterReceive = await prisma.equipment.findUnique({ where: { id: eqTransferA.id } });
    const overviewARes = await request({
      path: "/api/regional-admin/overview",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const eqListA2Res = await request({
      path: "/api/regional-admin/equipment",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const eqListB2Res = await request({
      path: "/api/regional-admin/equipment",
      method: "GET",
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    assert(
      "15a. Central-transfer receive succeeds and tags storageUnit with regionName + regionId",
      receiveRes.statusCode === 200 &&
        eqAfterReceive?.storageUnit === `Regional Depot (${regionA.name}) [${regionA.id}]`,
      `storageUnit=${eqAfterReceive?.storageUnit}`
    );
    assert(
      "15b. Overview equipment count matches equipment listing for Region A",
      overviewARes.statusCode === 200 &&
        eqListA2Res.statusCode === 200 &&
        overviewARes.data?.kpis?.equipmentTotal === eqListA2Res.data?.rows?.length,
      `overview=${overviewARes.data?.kpis?.equipmentTotal}, list=${eqListA2Res.data?.rows?.length}`
    );
    assert(
      "15c. Received central-transfer equipment is visible to Region A and hidden from Region B",
      eqListA2Res.data?.rows?.some((e) => e.id === eqTransferA.id) &&
        !eqListB2Res.data?.rows?.some((e) => e.id === eqTransferA.id)
    );

    // 16. Phase 1.2: Foreign equipment allocation denied
    const allocForeignEqRes = await request(
      {
        path: "/api/regional-admin/inventory/allocate-school",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      {
        schoolId: schoolA.id,
        busId: busA.id,
        itemType: "EQUIPMENT",
        equipmentId: eqB.id,
      }
    );
    assert(
      "16. POST /inventory/allocate-school with foreign equipmentId denied with 403",
      allocForeignEqRes.statusCode === 403,
      `status=${allocForeignEqRes.statusCode}`
    );

    // 17. Phase 1.2: Foreign busId during consumable creation denied
    const createConForeignBus = await request(
      {
        path: "/api/regional-admin/consumables",
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      },
      {
        name: `Cross Bus Consumable ${suffix}`,
        category: "Chemistry",
        currentStock: 10,
        minimumStock: 2,
        unitMetric: "bottles",
        busId: busB.id,
      }
    );
    assert(
      "17. POST /consumables with foreign busId denied with 403",
      createConForeignBus.statusCode === 403,
      `status=${createConForeignBus.statusCode}`
    );

    // 18. Phase 1.2: Super Admin PATCH /users/:id mass-assignment protection
    const userBefore = await prisma.user.findUniqueOrThrow({ where: { id: adminA.id } });
    const patchUserMassAssign = await request(
      {
        path: `/api/super-admin/resource/users/${adminA.id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
      },
      {
        name: "Regional Admin A Updated",
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$forged$forged",
        lastLoginAt: "2000-01-01T00:00:00.000Z",
        roleId: "forged-role-id",
      }
    );
    const userAfter = await prisma.user.findUniqueOrThrow({ where: { id: adminA.id } });
    assert(
      "18. PATCH /super-admin/resource/users/:id strips passwordHash, lastLoginAt, and roleId",
      patchUserMassAssign.statusCode === 200 &&
        userAfter.name === "Regional Admin A Updated" &&
        userAfter.passwordHash === userBefore.passwordHash &&
        userAfter.roleId === userBefore.roleId &&
        String(userAfter.lastLoginAt) === String(userBefore.lastLoginAt),
      `status=${patchUserMassAssign.statusCode}`
    );

    console.log(`\nResult: ${passed}/${total} assertions passed.`);
    if (passed !== total) {
      process.exitCode = 1;
    }
  } finally {
    // Cleanup test fixtures
    await prisma.auditLog.deleteMany({ where: { id: { in: cleanup.auditIds } } }).catch(() => undefined);
    await prisma.busMaintenanceRecord.deleteMany({ where: { id: { in: cleanup.maintenanceIds } } }).catch(() => undefined);
    await prisma.equipmentMovement.deleteMany({ where: { equipmentId: { in: cleanup.equipmentIds } } }).catch(() => undefined);
    await prisma.equipment.deleteMany({ where: { id: { in: cleanup.equipmentIds } } }).catch(() => undefined);
    await prisma.inventoryTransaction.deleteMany({ where: { id: { in: cleanup.txIds } } }).catch(() => undefined);
    await prisma.inventoryTransaction.deleteMany({ where: { consumableId: { in: cleanup.consumableIds } } }).catch(() => undefined);
    await prisma.consumable.deleteMany({ where: { id: { in: cleanup.consumableIds } } }).catch(() => undefined);
    await prisma.school.deleteMany({ where: { id: { in: cleanup.schoolIds } } }).catch(() => undefined);
    await prisma.block.deleteMany({ where: { id: { in: cleanup.blockIds } } }).catch(() => undefined);
    await prisma.district.deleteMany({ where: { id: { in: cleanup.districtIds } } }).catch(() => undefined);
    await prisma.bus.deleteMany({ where: { id: { in: cleanup.busIds } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: cleanup.userIds } } }).catch(() => undefined);
    await prisma.region.deleteMany({ where: { id: { in: cleanup.regionIds } } }).catch(() => undefined);

    await prisma.$disconnect();
    if (serverInstance) serverInstance.close();
  }
}

runPhase1Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
