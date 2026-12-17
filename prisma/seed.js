const bcrypt = require('bcryptjs');
const { ALL_PERMISSION_KEYS } = require('../src/constants/permissions');
const { ROLE_CODES, ROLE_UI_LABELS, DEFAULT_ROLE_PERMISSIONS } = require('../src/constants/roles');

async function seedRolesAndPermissions(prismaClient) {
  for (const key of ALL_PERMISSION_KEYS) {
    await prismaClient.permission.upsert({
      where: { key },
      update: {},
      create: { key, description: `Permission for ${key}` },
    });
  }

  const allPerms = await prismaClient.permission.findMany();
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  const roleRecords = {};
  for (const code of Object.values(ROLE_CODES)) {
    const role = await prismaClient.role.upsert({
      where: { code },
      update: { name: ROLE_UI_LABELS[code] },
      create: {
        code,
        name: ROLE_UI_LABELS[code],
        description: `${ROLE_UI_LABELS[code]} workspace role`,
      },
    });
    roleRecords[code] = role;

    const keys = DEFAULT_ROLE_PERMISSIONS[code] || [];
    for (const key of keys) {
      const permissionId = permMap.get(key);
      if (!permissionId) continue;
      await prismaClient.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  return roleRecords;
}

async function seedDatabase(prismaClient, options = { updateDemoPasswords: false }) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeding is disabled in production.');
  }
  console.log('[seed] Seeding construction-new database...');

  const roles = await seedRolesAndPermissions(prismaClient);
  const rolePasswordHashes = {
    [roles.ADMIN.id]: await bcrypt.hash('Admin@123', 10),
    [roles.PROJECT_MANAGER.id]: await bcrypt.hash('Manager@123', 10),
    [roles.VIEW_ONLY.id]: await bcrypt.hash('Viewer@123', 10),
  };

  const seedUsers = [
    {
      id: 'usr-1',
      name: 'Elena Vance',
      email: 'elena.vance@crestlinebuild.com',
      roleId: roles.ADMIN.id,
      title: 'VP of Residential Operations',
      phone: '(512) 555-0148',
      avatar: 'EV',
      assignedPropertyIds: ['prop-1', 'prop-2', 'prop-3', 'prop-4', 'prop-5'],
    },
    {
      id: 'usr-2',
      name: 'Marcus Sterling',
      email: 'm.sterling@crestlinebuild.com',
      roleId: roles.PROJECT_MANAGER.id,
      title: 'Senior Field Project Manager',
      phone: '(512) 555-0192',
      avatar: 'MS',
      specialty: 'Structural & Custom Builds',
      assignedPropertyIds: ['prop-1', 'prop-2', 'prop-5'],
    },
    {
      id: 'usr-3',
      name: 'Hannah Lindqvist',
      email: 'hannah.l@crestlinebuild.com',
      roleId: roles.PROJECT_MANAGER.id,
      title: 'Renovation Project Manager',
      phone: '(512) 555-0174',
      avatar: 'HL',
      specialty: 'High-End Interior & Historic Restorations',
      assignedPropertyIds: ['prop-2', 'prop-3', 'prop-4'],
    },
    {
      id: 'usr-4',
      name: 'Devon Brooks',
      email: 'd.brooks@crestlinebuild.com',
      roleId: roles.PROJECT_MANAGER.id,
      title: 'Residential Site Manager',
      phone: '(512) 555-0133',
      avatar: 'DB',
      specialty: 'Additions, Exterior & MEP Systems',
      assignedPropertyIds: ['prop-1', 'prop-4'],
    },
    {
      id: 'usr-5',
      name: 'Arthur Pendelton',
      email: 'arthur@pendeltoncapital.com',
      roleId: roles.VIEW_ONLY.id,
      title: 'Portfolio Stakeholder / Investor',
      phone: '(512) 555-0181',
      avatar: 'AP',
      assignedPropertyIds: ['prop-1', 'prop-2', 'prop-3'],
    },
    {
      id: 'usr-6',
      name: 'Claire Caldwell',
      email: 'claire.c@auditpartners.com',
      roleId: roles.VIEW_ONLY.id,
      title: 'Financial Auditor',
      phone: '(512) 555-0165',
      avatar: 'CC',
      assignedPropertyIds: ['prop-1', 'prop-2', 'prop-3', 'prop-4', 'prop-5'],
    },
  ];

  for (const u of seedUsers) {
    const roleHash = rolePasswordHashes[u.roleId];
    await prismaClient.user.upsert({
      where: { email: u.email },
      update: options.updateDemoPasswords ? { passwordHash: roleHash } : {},
      create: {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        title: u.title,
        specialty: u.specialty || null,
        avatar: u.avatar,
        passwordHash: roleHash,
        roleId: u.roleId,
        status: 'ACTIVE',
      },
    });
  }

  const seedProperties = [
    {
      id: 'prop-1',
      name: 'Oakridge Modern Estate',
      addressLine1: '742 Evergreen Terrace',
      city: 'Austin',
      state: 'TX',
      postalCode: '78704',
      propertyType: 'Single Family Residence',
      status: 'In Construction',
      bedrooms: 5,
      bathrooms: '4.5',
      yearBuilt: 1998,
      originalSquareFeet: 4650,
      renovatedSquareFeet: 5300,
      lotSize: '0.42 Acres',
      renovationStartDate: new Date('2025-02-14'),
      targetCompletionDate: new Date('2026-11-30'),
      purchasePrice: '1280000.00',
      asIsValue: '1320000.00',
      rehabBudget: '425000.00',
      afterRepairValue: '2250000.00',
      holdingCostsMonthly: '6400.00',
      financingType: 'Construction Loan (65% LTV)',
      pool: true,
      amenities: [
        'Heated Saltwater Pool',
        'Chef’s Butler Pantry',
        'Smart Home Lutron Lighting',
        '3-Car Climate Garage',
        'White Oak Wide-Plank Flooring',
        'Outdoor Summer Kitchen',
      ],
      notes: 'Full gut-renovation of main living level plus primary suite wing expansion.',
      coverPhotoUrl:
        'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1000&q=80',
    },
    {
      id: 'prop-2',
      name: 'Cedar Creek Craftsman',
      addressLine1: '1809 Barton Springs Rd',
      city: 'Austin',
      state: 'TX',
      postalCode: '78703',
      propertyType: 'Historic Bungalow',
      status: 'In Renovation',
      bedrooms: 4,
      bathrooms: '3.0',
      yearBuilt: 1936,
      originalSquareFeet: 2980,
      renovatedSquareFeet: 3460,
      lotSize: '0.24 Acres',
      renovationStartDate: new Date('2025-05-10'),
      targetCompletionDate: new Date('2026-09-15'),
      purchasePrice: '895000.00',
      asIsValue: '910000.00',
      rehabBudget: '260000.00',
      afterRepairValue: '1490000.00',
      holdingCostsMonthly: '4300.00',
      financingType: 'Private Equity Cash Pool',
      adu: true,
      amenities: [
        'Original Restored Millwork',
        'Detached ADU Studio',
        'Standing Seam Metal Roof',
        'Custom Soapstone Counters',
        'Screened Cedar Porch',
      ],
      notes: 'Historic facade preservation required; structural pier & beam leveling complete.',
      coverPhotoUrl:
        'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1000&q=80',
    },
    {
      id: 'prop-3',
      name: 'Sycamore Ridge New Build',
      addressLine1: '4105 Ridgelea Drive',
      city: 'Austin',
      state: 'TX',
      postalCode: '78731',
      propertyType: 'Ground-Up Custom Home',
      status: 'In Construction',
      bedrooms: 5,
      bathrooms: '5.5',
      yearBuilt: 2026,
      originalSquareFeet: 5400,
      renovatedSquareFeet: 5400,
      lotSize: '0.58 Acres',
      renovationStartDate: new Date('2025-01-20'),
      targetCompletionDate: new Date('2027-01-25'),
      purchasePrice: '740000.00',
      asIsValue: '750000.00',
      rehabBudget: '1180000.00',
      afterRepairValue: '2650000.00',
      holdingCostsMonthly: '7850.00',
      financingType: 'Bank Ground-Up Construction Facility',
      finishedBasement: true,
      amenities: [
        'Panoramic Hill Country Terrace',
        'Elevator Ready Shaft',
        'Solar + Dual Battery Backup',
        'Wine Cellar (600 Bottles)',
        'Sauna & Cold Plunge Suite',
      ],
      notes: 'Lot acquired vacant; ground-up steel & limestone architectural residence.',
      coverPhotoUrl:
        'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=80',
    },
    {
      id: 'prop-4',
      name: 'Willowbrook Courtyard Residence',
      addressLine1: '924 West Lynn Street',
      city: 'Austin',
      state: 'TX',
      postalCode: '78703',
      propertyType: 'Single Family Residence',
      status: 'Completed',
      bedrooms: 3,
      bathrooms: '2.5',
      yearBuilt: 1974,
      originalSquareFeet: 2420,
      renovatedSquareFeet: 2420,
      lotSize: '0.19 Acres',
      renovationStartDate: new Date('2024-08-05'),
      targetCompletionDate: new Date('2025-11-18'),
      purchasePrice: '760000.00',
      asIsValue: '780000.00',
      rehabBudget: '195000.00',
      afterRepairValue: '1215000.00',
      holdingCostsMonthly: '3750.00',
      financingType: 'Bridge Renovation Facility',
      amenities: [
        'Private xeriscaped courtyard',
        'European Tilt-Turn Windows',
        'Tankless Recirculating Water',
        'Custom Walnut Cabinetry',
      ],
      notes: 'All municipal CO inspections passed. Final punch list closed.',
      coverPhotoUrl:
        'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=80',
    },
    {
      id: 'prop-5',
      name: 'Highland Park Tudor',
      addressLine1: '3312 Beverly Road',
      city: 'Austin',
      state: 'TX',
      postalCode: '78703',
      propertyType: 'Single Family Residence',
      status: 'Planning',
      bedrooms: 4,
      bathrooms: '3.5',
      yearBuilt: 1952,
      originalSquareFeet: 3410,
      renovatedSquareFeet: 3650,
      lotSize: '0.31 Acres',
      renovationStartDate: new Date('2026-01-12'),
      targetCompletionDate: new Date('2027-04-30'),
      purchasePrice: '1120000.00',
      asIsValue: '1120000.00',
      rehabBudget: '340000.00',
      afterRepairValue: '1850000.00',
      holdingCostsMonthly: '5100.00',
      financingType: 'Conventional Renovation Reserve',
      amenities: [
        'Vaulted Great Room',
        'Masonry Wood-Burning Fireplace',
        'Slate Entryway',
        'Dual Home Offices',
      ],
      notes: 'Architectural drawings submitted to city permitting office.',
      coverPhotoUrl:
        'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1000&q=80',
    },
  ];

  for (const prop of seedProperties) {
    const { amenities, ...fields } = prop;
    await prismaClient.property.upsert({
      where: { id: prop.id },
      update: {},
      create: {
        ...fields,
        amenitiesJson: JSON.stringify(amenities),
      },
    });
  }

  for (const u of seedUsers) {
    for (const propertyId of u.assignedPropertyIds) {
      await prismaClient.userPropertyAccess.upsert({
        where: { userId_propertyId: { userId: u.id, propertyId } },
        update: {},
        create: {
          userId: u.id,
          propertyId,
          grantedByUserId: 'usr-1',
        },
      });
    }
  }

  const seedProjects = [
    {
      id: 'proj-101',
      propertyId: 'prop-1',
      name: 'Main Level Structural Open-Plan & Kitchen Rebuild',
      projectType: 'Interior Renovation',
      status: 'In Progress',
      priority: 'High',
      projectManagerUserId: 'usr-2',
      startDate: new Date('2025-04-01'),
      targetCompletionDate: new Date('2026-08-30'),
      completionPercent: 78,
      permitNumber: 'AUS-BLD-2025-8841',
      contractor: 'Apex Custom Framing & Interiors',
      description:
        'Load-bearing LVL beam installation, full chef kitchen relocation, custom white oak millwork, and new HVAC trunk routing.',
      milestones: [
        { id: 'proj-101-m1', title: 'Structural Engineering & LVL Beam Install', status: 'Completed', dueDate: '2025-06-15', sortOrder: 1 },
        { id: 'proj-101-m2', title: 'Rough-In Plumbing, Electrical & HVAC', status: 'Completed', dueDate: '2025-09-10', sortOrder: 2 },
        { id: 'proj-101-m3', title: 'Custom Millwork & Stone Countertops', status: 'In Progress', dueDate: '2026-06-20', sortOrder: 3 },
        { id: 'proj-101-m4', title: 'Appliance Commissioning & Final Trim', status: 'Pending', dueDate: '2026-08-25', sortOrder: 4 },
      ],
    },
    {
      id: 'proj-102',
      propertyId: 'prop-1',
      name: 'Primary Wing Addition & Backyard Pool Deck',
      projectType: 'Addition & Exterior',
      status: 'In Progress',
      priority: 'Medium',
      projectManagerUserId: 'usr-4',
      startDate: new Date('2025-07-15'),
      targetCompletionDate: new Date('2026-11-20'),
      completionPercent: 52,
      permitNumber: 'AUS-EXT-2025-9914',
      contractor: 'Bluebonnet Masonry & Aquatics',
      description:
        '650 sq ft primary suite ground-floor extension plus travertine pool surround and covered cedar pergola.',
      milestones: [
        { id: 'proj-102-m1', title: 'Foundation Slab Pour & Pool Gunite', status: 'Completed', dueDate: '2025-10-05', sortOrder: 1 },
        { id: 'proj-102-m2', title: 'Framing, Sheathing & Window Glazing', status: 'Completed', dueDate: '2026-02-12', sortOrder: 2 },
        { id: 'proj-102-m3', title: 'Bathroom Waterproofing & Tile Assembly', status: 'In Progress', dueDate: '2026-08-01', sortOrder: 3 },
        { id: 'proj-102-m4', title: 'Pool Plaster & Hardscape Final', status: 'Pending', dueDate: '2026-11-10', sortOrder: 4 },
      ],
    },
    {
      id: 'proj-103',
      propertyId: 'prop-2',
      name: 'Historic Pier & Beam Foundation + Envelope Restoration',
      projectType: 'Structural & Exterior',
      status: 'Completed',
      priority: 'High',
      projectManagerUserId: 'usr-2',
      startDate: new Date('2025-06-01'),
      targetCompletionDate: new Date('2025-12-15'),
      actualCompletionDate: new Date('2025-12-15'),
      completionPercent: 100,
      permitNumber: 'AUS-HIS-2025-3302',
      contractor: 'Heritage Foundation Specialists',
      description:
        '34 steel-pressed concrete piers, sill plate replacement, standing-seam galvalume roof, and period-accurate sash window rebuild.',
      milestones: [
        { id: 'proj-103-m1', title: 'House Leveling & Pier Installation', status: 'Completed', dueDate: '2025-08-10', sortOrder: 1 },
        { id: 'proj-103-m2', title: 'Standing Seam Metal Roofing', status: 'Completed', dueDate: '2025-10-15', sortOrder: 2 },
        { id: 'proj-103-m3', title: 'Historic Commission Exterior Sign-off', status: 'Completed', dueDate: '2025-12-12', sortOrder: 3 },
      ],
    },
    {
      id: 'proj-104',
      propertyId: 'prop-2',
      name: 'Bungalow Baths, Kitchen & Detached ADU Finish-Out',
      projectType: 'Interior Renovation',
      status: 'In Progress',
      priority: 'High',
      projectManagerUserId: 'usr-3',
      startDate: new Date('2026-01-10'),
      targetCompletionDate: new Date('2026-09-10'),
      completionPercent: 64,
      permitNumber: 'AUS-ADU-2026-1104',
      contractor: 'Vanguard Artisan Builders',
      description:
        'Complete interior modernization preserving 1936 trim profiles while adding a 480 sq ft backyard studio ADU.',
      milestones: [
        { id: 'proj-104-m1', title: 'ADU Framing & Utility Trenching', status: 'Completed', dueDate: '2026-03-18', sortOrder: 1 },
        { id: 'proj-104-m2', title: 'Drywall, Plaster Skim & Tile Work', status: 'In Progress', dueDate: '2026-07-05', sortOrder: 2 },
        { id: 'proj-104-m3', title: 'Fixture Trim & Final Inspection', status: 'Pending', dueDate: '2026-09-01', sortOrder: 3 },
      ],
    },
    {
      id: 'proj-105',
      propertyId: 'prop-3',
      name: 'Ground-Up Core Shell, Steel Frame & Limestone Facade',
      projectType: 'New Construction',
      status: 'In Progress',
      priority: 'High',
      projectManagerUserId: 'usr-3',
      startDate: new Date('2025-03-15'),
      targetCompletionDate: new Date('2026-12-20'),
      completionPercent: 61,
      permitNumber: 'AUS-NEW-2025-0419',
      contractor: 'Hill Country Structural Builders',
      description:
        'New 5,400 sq ft two-story custom residence featuring structural steel cantilevers, Texas Lueders limestone, and high-performance glazing.',
      milestones: [
        { id: 'proj-105-m1', title: 'Site Excavation & Post-Tension Slab', status: 'Completed', dueDate: '2025-07-01', sortOrder: 1 },
        { id: 'proj-105-m2', title: 'Structural Steel & Framing Dry-In', status: 'Completed', dueDate: '2025-12-18', sortOrder: 2 },
        { id: 'proj-105-m3', title: 'MEP Rough-Ins & Spray Foam Insulation', status: 'In Progress', dueDate: '2026-07-30', sortOrder: 3 },
        { id: 'proj-105-m4', title: 'Interior Finishes & Landscaping', status: 'Pending', dueDate: '2026-12-15', sortOrder: 4 },
      ],
    },
    {
      id: 'proj-106',
      propertyId: 'prop-4',
      name: 'Full Interior Remodel & Courtyard Glazing Upgrade',
      projectType: 'Full Renovation',
      status: 'Completed',
      priority: 'Medium',
      projectManagerUserId: 'usr-4',
      startDate: new Date('2024-09-10'),
      targetCompletionDate: new Date('2025-11-12'),
      actualCompletionDate: new Date('2025-11-12'),
      completionPercent: 100,
      permitNumber: 'AUS-REM-2024-7120',
      contractor: 'Modernist Residential Group',
      description:
        'Complete kitchen/bath transformation, multi-slide courtyard glass wall, and drought-tolerant architectural hardscaping.',
      milestones: [
        { id: 'proj-106-m1', title: 'Demolition & Multi-Slide Header', status: 'Completed', dueDate: '2024-11-20', sortOrder: 1 },
        { id: 'proj-106-m2', title: 'Walnut Millwork & Terrazzo Baths', status: 'Completed', dueDate: '2025-07-15', sortOrder: 2 },
        { id: 'proj-106-m3', title: 'Certificate of Occupancy Issued', status: 'Completed', dueDate: '2025-11-12', sortOrder: 3 },
      ],
    },
    {
      id: 'proj-107',
      propertyId: 'prop-5',
      name: 'Architectural Pre-Construction, Demo & MEP Rewire',
      projectType: 'Pre-Construction',
      status: 'Planning',
      priority: 'Medium',
      projectManagerUserId: 'usr-2',
      startDate: new Date('2026-03-01'),
      targetCompletionDate: new Date('2027-04-15'),
      completionPercent: 15,
      permitNumber: 'AUS-PLN-2026-2058',
      contractor: 'Crestline In-House General Contracting',
      description:
        'Asbestos abatement clearance, 400A electrical service upgrade, and full second-story dormer structural engineering.',
      milestones: [
        { id: 'proj-107-m1', title: 'As-Built Laser Scan & Engineering Plans', status: 'Completed', dueDate: '2026-04-01', sortOrder: 1 },
        { id: 'proj-107-m2', title: 'City Plan Review Approval', status: 'In Progress', dueDate: '2026-07-15', sortOrder: 2 },
        { id: 'proj-107-m3', title: 'Selective Interior Demo', status: 'Pending', dueDate: '2026-08-15', sortOrder: 3 },
      ],
    },
  ];

  for (const prj of seedProjects) {
    const { milestones, ...fields } = prj;
    const pm = seedUsers.find((u) => u.id === prj.projectManagerUserId);
    await prismaClient.project.upsert({
      where: { id: prj.id },
      update: {},
      create: {
        ...fields,
        managerName: pm?.name || null,
        managerPhone: pm?.phone || null,
        managerEmail: pm?.email || null,
      },
    });

    for (const ms of milestones) {
      await prismaClient.projectMilestone.upsert({
        where: { id: ms.id },
        update: {},
        create: {
          id: ms.id,
          projectId: prj.id,
          title: ms.title,
          status: ms.status,
          dueDate: new Date(ms.dueDate),
          sortOrder: ms.sortOrder,
        },
      });
    }
  }

  const seedRepairItems = [
    { id: 'b-1', projectId: 'proj-101', category: 'Structural & Framing', name: 'Engineered LVL Beam & Load Wall Removal', vendor: 'Apex Custom Framing', estimatedCost: '42000.00', finalCost: '44850.00', status: 'Paid', description: 'Required additional steel flitch plate per structural engineer.', completedAt: new Date('2025-06-15') },
    { id: 'b-2', projectId: 'proj-101', category: 'Kitchen & Millwork', name: 'Rift-Sawn White Oak Cabinetry & Pantry Package', vendor: 'Bespoke Joinery Co.', estimatedCost: '68000.00', finalCost: '66500.00', status: 'Paid', description: 'Trade volume discount applied.', completedAt: new Date('2026-05-10') },
    { id: 'b-3', projectId: 'proj-101', category: 'Stone & Surfaces', name: 'Taj Mahal Quartzite Slabs & Waterfall Fabrication', vendor: 'Austin Stone Works', estimatedCost: '29500.00', finalCost: '31200.00', status: 'Invoiced', description: 'Upgraded backsplash to full-height slab.' },
    { id: 'b-4', projectId: 'proj-101', category: 'MEP Systems', name: 'Variable-Speed Zoned HVAC & Smart Lutron Panel', vendor: 'Lone Star Mechanical', estimatedCost: '54000.00', finalCost: '53100.00', status: 'Paid', description: 'Completed ahead of schedule.', completedAt: new Date('2025-09-12') },
    { id: 'b-5', projectId: 'proj-102', category: 'Foundation & Concrete', name: 'Primary Addition Slab & Pool Shell Gunite', vendor: 'Bluebonnet Masonry', estimatedCost: '88000.00', finalCost: '92400.00', status: 'Paid', description: 'Limestone rock excavation add-on (18 hrs hydraulic breaker).', completedAt: new Date('2025-10-05') },
    { id: 'b-6', projectId: 'proj-102', category: 'Tile & Bath Finishes', name: 'Primary Wet-Room Marble, Steam Unit & Brass Trim', vendor: 'Waterworks Trade', estimatedCost: '46000.00', finalCost: '45200.00', status: 'Committed', description: 'Fixtures on site.' },
    { id: 'b-7', projectId: 'proj-102', category: 'Exterior & Hardscape', name: 'Travertine Pool Decking & Cedar Pergola', vendor: 'Bluebonnet Masonry', estimatedCost: '64000.00', finalCost: '64000.00', status: 'Estimated', description: 'Fixed-price contract signed.' },
    { id: 'b-8', projectId: 'proj-103', category: 'Foundation & Structural', name: 'Pier & Beam Leveling (34 Steel Piers + Sill Beams)', vendor: 'Heritage Foundation Specialists', estimatedCost: '52000.00', finalCost: '49800.00', status: 'Paid', description: '2 fewer interior piers needed after soil test.', completedAt: new Date('2025-08-10') },
    { id: 'b-9', projectId: 'proj-103', category: 'Roofing & Envelope', name: '24-Gauge Standing Seam Metal Roof & Gutters', vendor: 'Capitol Metal Roofing', estimatedCost: '38500.00', finalCost: '39200.00', status: 'Paid', description: 'Added copper rain chains at front porch.', completedAt: new Date('2025-10-15') },
    { id: 'b-10', projectId: 'proj-104', category: 'ADU Construction', name: '480 Sq Ft Backyard Studio Shell & Utility Tie-In', vendor: 'Vanguard Artisan Builders', estimatedCost: '112000.00', finalCost: '116500.00', status: 'Invoiced', description: 'Deeper sewer tap required at alley easement.' },
    { id: 'b-11', projectId: 'proj-104', category: 'Interior Finishes', name: 'Soapstone Kitchen, Period Tile Baths & Refinished Pine', vendor: 'Vanguard Artisan Builders', estimatedCost: '58000.00', finalCost: '56900.00', status: 'Committed', description: 'Original pine floors salvaged successfully.' },
    { id: 'b-12', projectId: 'proj-105', category: 'Sitework & Foundation', name: 'Hillside Grading, Retaining Walls & Post-Tension Slab', vendor: 'Hill Country Structural', estimatedCost: '215000.00', finalCost: '224000.00', status: 'Paid', description: 'Engineered drainage pier reinforcement.', completedAt: new Date('2025-07-01') },
    { id: 'b-13', projectId: 'proj-105', category: 'Framing & Steel', name: 'Structural Steel Cantilever Package & Lumber Framing', vendor: 'Brazos Steel & Frame', estimatedCost: '290000.00', finalCost: '286500.00', status: 'Paid', description: 'Lumber spot price locked favorably.', completedAt: new Date('2025-12-18') },
    { id: 'b-14', projectId: 'proj-105', category: 'Windows & Exterior', name: 'Thermally Broken Aluminum Window Wall & Limestone Veneer', vendor: 'Western Architectural Glass', estimatedCost: '245000.00', finalCost: '248900.00', status: 'Invoiced', description: 'Low-E solar coating upgrade on west elevation.' },
    { id: 'b-15', projectId: 'proj-105', category: 'MEP & Solar', name: 'Complete MEP, 14kW Solar Array & Dual Battery Storage', vendor: 'SunGrid & Lone Star MEP', estimatedCost: '195000.00', finalCost: '195000.00', status: 'Committed', description: 'Rough-in 80% complete.' },
    { id: 'b-16', projectId: 'proj-106', category: 'Glazing & Structural', name: '20-Foot Multi-Slide Courtyard Glass Door & Steel Header', vendor: 'Modernist Residential Group', estimatedCost: '62000.00', finalCost: '60800.00', status: 'Paid', description: 'Closed under budget.', completedAt: new Date('2025-04-12') },
    { id: 'b-17', projectId: 'proj-106', category: 'Interior & Landscape', name: 'Walnut Kitchen, Terrazzo Baths & Xeriscape Courtyard', vendor: 'Modernist Residential Group', estimatedCost: '128000.00', finalCost: '125400.00', status: 'Paid', description: 'Final retainage released.', completedAt: new Date('2025-11-12') },
    { id: 'b-18', projectId: 'proj-107', category: 'Architecture & Permits', name: 'Architectural Drawings, Structural Engineering & City Fees', vendor: 'Studio Meridian Architects', estimatedCost: '48000.00', finalCost: '48000.00', status: 'Invoiced', description: 'In municipal plan review.' },
    { id: 'b-19', projectId: 'proj-107', category: 'Electrical & Demo', name: '400A Underground Service Upgrade & Interior Selective Demo', vendor: 'Crestline GC', estimatedCost: '65000.00', finalCost: null, status: 'Estimated', description: 'Scheduled immediately post-permit (final cost pending).' },
  ];

  for (const item of seedRepairItems) {
    await prismaClient.repairItem.upsert({
      where: { id: item.id },
      update: {},
      create: {
        ...item,
        createdByUserId: 'usr-1',
      },
    });
  }

  const seedPhotos = [
    { id: 'ph-1', propertyId: 'prop-1', projectId: 'proj-101', stage: 'BEFORE', title: 'Original 1998 Partitioned Kitchen & Drop Ceiling', caption: 'Prior to load-bearing wall removal and LVL header engineering.', takenDate: new Date('2025-03-22'), uploadedByUserId: 'usr-2', room: 'Kitchen / Great Room', externalUrl: 'https://images.unsplash.com/photo-1556912172-45b7abe8b7e1?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-2', propertyId: 'prop-2', projectId: 'proj-103', stage: 'BEFORE', title: '1936 Bungalow Front Porch Settling Condition', caption: '3.2-inch pier differential settlement documented before house leveling.', takenDate: new Date('2025-05-28'), uploadedByUserId: 'usr-2', room: 'Front Elevation', externalUrl: 'https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-3', propertyId: 'prop-4', projectId: 'proj-106', stage: 'BEFORE', title: 'Dated Courtyard Masonry & Single French Door', caption: 'Existing low-lintel exterior wall prior to 20ft multi-slide opening.', takenDate: new Date('2024-09-02'), uploadedByUserId: 'usr-4', room: 'Rear Courtyard', externalUrl: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-4', propertyId: 'prop-1', projectId: 'proj-101', stage: 'DURING', title: 'Steel-Flitched LVL Beam & Rough-In Inspection', caption: '28-foot clear span structural beam passed city framing inspection.', takenDate: new Date('2025-08-14'), uploadedByUserId: 'usr-2', room: 'Great Room', externalUrl: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-5', propertyId: 'prop-3', projectId: 'proj-105', stage: 'DURING', title: 'Second-Story Structural Steel Cantilever Assembly', caption: 'Crane erection of W14 wide-flange steel terrace framing.', takenDate: new Date('2025-11-19'), uploadedByUserId: 'usr-3', room: 'Structural Shell', externalUrl: 'https://images.unsplash.com/photo-1541888946425-d81bb19240f5?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-6', propertyId: 'prop-2', projectId: 'proj-104', stage: 'DURING', title: 'Backyard ADU Studio Framing & Sheathing', caption: 'Zip-system structural sheathing taped and window openings flashed.', takenDate: new Date('2026-03-15'), uploadedByUserId: 'usr-3', room: 'Detached ADU', externalUrl: 'https://images.unsplash.com/photo-1590381105924-c72589b9ef3f?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-7', propertyId: 'prop-1', projectId: 'proj-102', stage: 'DURING', title: 'Primary Addition Framing & Pool Gunite Cure', caption: 'Saltwater pool shell curing alongside new primary suite framing.', takenDate: new Date('2026-01-24'), uploadedByUserId: 'usr-4', room: 'Rear Exterior', externalUrl: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-8', propertyId: 'prop-4', projectId: 'proj-106', stage: 'AFTER', title: 'Completed Walnut Chef Kitchen & Courtyard Flow', caption: 'Bookmatched American walnut cabinetry with integrated Miele suite.', takenDate: new Date('2025-11-08'), uploadedByUserId: 'usr-4', room: 'Kitchen', externalUrl: 'https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-9', propertyId: 'prop-4', projectId: 'proj-106', stage: 'AFTER', title: 'Architectural Courtyard & Multi-Slide Glazing', caption: 'Seamless indoor-outdoor limestone terrace and architectural planters.', takenDate: new Date('2025-11-10'), uploadedByUserId: 'usr-4', room: 'Exterior Courtyard', externalUrl: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-10', propertyId: 'prop-2', projectId: 'proj-103', stage: 'AFTER', title: 'Restored 1936 Craftsman Facade & Standing Seam Roof', caption: 'Historic preservation board approved exterior with galvalume roof.', takenDate: new Date('2025-12-14'), uploadedByUserId: 'usr-2', room: 'Front Elevation', externalUrl: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=80' },
    { id: 'ph-11', propertyId: 'prop-1', projectId: 'proj-101', stage: 'AFTER', title: 'Rift White Oak Island & Taj Mahal Quartzite Install', caption: 'Completed kitchen island millwork prior to final pendant lighting.', takenDate: new Date('2026-06-18'), uploadedByUserId: 'usr-2', room: 'Kitchen', externalUrl: 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=900&q=80' },
  ];

  for (const ph of seedPhotos) {
    await prismaClient.photo.upsert({
      where: { id: ph.id },
      update: {},
      create: ph,
    });
  }

  const seedThreads = [
    {
      id: 'thr-1',
      subject: 'Taj Mahal Slab Vein-Match Approval — Oakridge Kitchen',
      propertyId: 'prop-1',
      projectId: 'proj-101',
      tag: 'Material Approval',
      createdByUserId: 'usr-2',
      messages: [
        { id: 'msg-1', senderUserId: 'usr-2', body: 'Elena — Austin Stone Works templated the 11-foot island today. Requiring sign-off on the $1,700 full-height slab backsplash upgrade before fabrication starts Thursday.', createdAt: new Date('2026-12-12T15:42:00Z') },
        { id: 'msg-2', senderUserId: 'usr-1', body: 'Approved. We saved $1,500 on the bespoke cabinetry package so the net variance on the kitchen remains virtually flat. Proceed with fabrication.', createdAt: new Date('2026-12-12T16:15:00Z') },
        { id: 'msg-3', senderUserId: 'usr-2', body: 'Confirmed with fabricator. Install scheduled for next Tuesday at 8:00 AM. Updated budget line item b-3 to $31,200.', createdAt: new Date('2026-12-13T09:10:00Z') },
      ],
    },
    {
      id: 'thr-2',
      subject: 'Alley Sewer Tap Depth Change Order — Cedar Creek ADU',
      propertyId: 'prop-2',
      projectId: 'proj-104',
      tag: 'Site Issue',
      createdByUserId: 'usr-3',
      messages: [
        { id: 'msg-4', senderUserId: 'usr-3', body: 'City inspector required our ADU sanitary tie-in to connect 4 feet deeper at the rear alley main. Vanguard submitted a $4,500 trench shoring & plumbing delta.', createdAt: new Date('2026-12-11T11:20:00Z') },
        { id: 'msg-5', senderUserId: 'usr-1', body: 'Thanks Hannah. Our foundation pier work came in $2,200 under estimate, which helps absorb part of this. Log the final cost update in Renovation Budget.', createdAt: new Date('2026-12-11T13:05:00Z') },
      ],
    },
    {
      id: 'thr-3',
      subject: 'Sycamore Ridge — Solar + Battery Commissioning Schedule',
      propertyId: 'prop-3',
      projectId: 'proj-105',
      tag: 'Schedule Update',
      createdByUserId: 'usr-3',
      messages: [
        { id: 'msg-6', senderUserId: 'usr-3', body: 'SunGrid confirmed delivery of the dual battery storage cabinets for the garage mechanical room. Rough-in electrical inspection passed with zero deficiencies.', createdAt: new Date('2026-12-09T14:30:00Z') },
        { id: 'msg-7', senderUserId: 'usr-5', body: 'Great progress on Sycamore Ridge. Appreciate the clean inspection record.', createdAt: new Date('2026-12-09T17:12:00Z') },
      ],
    },
    {
      id: 'thr-4',
      subject: 'Highland Park Tudor — Municipal Plan Review Comments',
      propertyId: 'prop-5',
      projectId: 'proj-107',
      tag: 'Permitting',
      createdByUserId: 'usr-2',
      messages: [
        { id: 'msg-8', senderUserId: 'usr-2', body: 'Studio Meridian uploaded impervious cover calculations requested by Austin Development Services. Expecting formal building permit release within 12 business days.', createdAt: new Date('2026-12-08T10:00:00Z') },
      ],
    },
  ];

  for (const thr of seedThreads) {
    const { messages, ...threadFields } = thr;
    await prismaClient.messageThread.upsert({
      where: { id: thr.id },
      update: {},
      create: threadFields,
    });
    for (const m of messages) {
      await prismaClient.message.upsert({
        where: { id: m.id },
        update: {},
        create: {
          id: m.id,
          threadId: thr.id,
          propertyId: thr.propertyId,
          projectId: thr.projectId,
          senderUserId: m.senderUserId,
          body: m.body,
          createdAt: m.createdAt,
        },
      });
    }
  }

  await prismaClient.workspaceSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      companyName: 'Crestline Residential Partners LLC',
      licenseNumber: 'TX-GC-884920',
      primaryEmail: 'operations@crestlinebuild.com',
      primaryPhone: '(512) 555-0100',
      headquarters: '600 Congress Ave, Suite 1400, Austin, TX 78701',
      currency: 'USD ($)',
      fiscalYearStart: 'January',
      varianceAlertThresholdPercent: 5,
      requirePhotoOnMilestone: true,
      notifyOnOverBudgetLineItem: true,
      notifyStakeholdersWeeklyDigest: true,
      autoRestrictUnassignedProperties: true,
    },
  });

  console.log('[seed] Seed complete! Role credentials: Admin@123 | Manager@123 | Viewer@123');
}

if (require.main === module) {
  // eslint-disable-next-line global-require
  const { PrismaClient } = require('@prisma/client');
  const cliPrisma = new PrismaClient();
  seedDatabase(cliPrisma)
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await cliPrisma.$disconnect();
    });
}

module.exports = {
  seedRolesAndPermissions,
  seedDatabase,
};
