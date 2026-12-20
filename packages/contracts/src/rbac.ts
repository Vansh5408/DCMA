import { z } from 'zod';

/**
 * Canonical granular permission catalog spanning all 25 DCAM modules.
 * Format: `<module>:<action>` (or `<module>:<subresource>:<action>`).
 */
export interface PermissionCatalogEntry {
  readonly key: string;
  readonly module: string;
  readonly action: string;
  readonly description: string;
}

export const DCAM_PERMISSION_CATALOG: readonly PermissionCatalogEntry[] = [
  // Module 01: Executive Dashboard
  {
    key: 'dashboard:read',
    module: 'dashboard',
    action: 'read',
    description: 'View executive dashboard metrics and capacity summaries',
  },
  {
    key: 'dashboard:manage',
    module: 'dashboard',
    action: 'manage',
    description: 'Configure executive dashboard widgets and preferences',
  },

  // Module 02: Organization & Multi-Tenant Management
  {
    key: 'organization:read',
    module: 'organization',
    action: 'read',
    description: 'View organization profile and tenant settings',
  },
  {
    key: 'organization:update',
    module: 'organization',
    action: 'update',
    description: 'Update organization metadata and operational policies',
  },
  {
    key: 'organization:settings:manage',
    module: 'organization',
    action: 'settings:manage',
    description: 'Manage organization security, naming, and retention settings',
  },

  // Module 03: User, Identity & Access Management (RBAC)
  {
    key: 'users:read',
    module: 'users',
    action: 'read',
    description: 'List and inspect organization members',
  },
  {
    key: 'users:create',
    module: 'users',
    action: 'create',
    description: 'Invite or provision organization members',
  },
  {
    key: 'users:update',
    module: 'users',
    action: 'update',
    description: 'Update organization member status or attributes',
  },
  {
    key: 'users:disable',
    module: 'users',
    action: 'disable',
    description: 'Suspend or revoke organization memberships',
  },
  {
    key: 'roles:read',
    module: 'roles',
    action: 'read',
    description: 'Inspect system and custom tenant RBAC roles',
  },
  {
    key: 'roles:create',
    module: 'roles',
    action: 'create',
    description: 'Create custom tenant-scoped RBAC roles',
  },
  {
    key: 'roles:update',
    module: 'roles',
    action: 'update',
    description: 'Modify custom tenant-scoped RBAC roles',
  },
  {
    key: 'roles:delete',
    module: 'roles',
    action: 'delete',
    description: 'Delete unused custom tenant-scoped RBAC roles',
  },
  {
    key: 'roles:assign',
    module: 'roles',
    action: 'assign',
    description: 'Assign tenant-scoped roles to organization memberships',
  },

  // Module 04: Data Center Site and Facility Management
  {
    key: 'sites:read',
    module: 'sites',
    action: 'read',
    description: 'View data center sites, halls, cages, and rows',
  },
  {
    key: 'sites:create',
    module: 'sites',
    action: 'create',
    description: 'Create data center sites, halls, and cages',
  },
  {
    key: 'sites:update',
    module: 'sites',
    action: 'update',
    description: 'Modify data center sites and facility metadata',
  },
  {
    key: 'sites:manage',
    module: 'sites',
    action: 'manage',
    description: 'Administer site operational settings and facility policies',
  },
  {
    key: 'sites:suspend',
    module: 'sites',
    action: 'suspend',
    description: 'Suspend or resume data center site operational availability',
  },
  {
    key: 'sites:archive',
    module: 'sites',
    action: 'archive',
    description: 'Decommission or archive data center sites while retaining history',
  },
  {
    key: 'sites:contacts:read',
    module: 'sites',
    action: 'contacts:read',
    description: 'View primary and emergency site contact details',
  },
  {
    key: 'sites:delete',
    module: 'sites',
    action: 'delete',
    description: 'Decommission or archive data center sites',
  },
  {
    key: 'buildings:read',
    module: 'buildings',
    action: 'read',
    description: 'View buildings within authorized data center sites',
  },
  {
    key: 'buildings:create',
    module: 'buildings',
    action: 'create',
    description: 'Create buildings under data center sites',
  },
  {
    key: 'buildings:update',
    module: 'buildings',
    action: 'update',
    description: 'Update building configuration and lifecycle state',
  },
  {
    key: 'floors:read',
    module: 'floors',
    action: 'read',
    description: 'View building floors and level layouts',
  },
  {
    key: 'floors:create',
    module: 'floors',
    action: 'create',
    description: 'Create floors within data center buildings',
  },
  {
    key: 'floors:update',
    module: 'floors',
    action: 'update',
    description: 'Update floor metadata and lifecycle state',
  },
  {
    key: 'rooms:read',
    module: 'rooms',
    action: 'read',
    description: 'View rooms, data halls, meet-me, electrical, and cooling rooms',
  },
  {
    key: 'rooms:create',
    module: 'rooms',
    action: 'create',
    description: 'Create rooms and data halls on building floors',
  },
  {
    key: 'rooms:update',
    module: 'rooms',
    action: 'update',
    description: 'Update room metadata, area, and operational status',
  },
  {
    key: 'rows:read',
    module: 'rows',
    action: 'read',
    description: 'View physical cabinet rows inside rooms and data halls',
  },
  {
    key: 'rows:create',
    module: 'rows',
    action: 'create',
    description: 'Create physical cabinet rows inside rooms',
  },
  {
    key: 'rows:update',
    module: 'rows',
    action: 'update',
    description: 'Update physical row orientation, naming, and operational status',
  },

  // Module 05: Interactive Floor Plan
  {
    key: 'floor_plans:read',
    module: 'floor_plans',
    action: 'read',
    description: 'View 2D data hall floor plans and layouts',
  },
  {
    key: 'floor_plans:create',
    module: 'floor_plans',
    action: 'create',
    description: 'Create floor plans and placed facility items',
  },
  {
    key: 'floor_plans:update',
    module: 'floor_plans',
    action: 'update',
    description: 'Edit floor plan geometry and item positions',
  },
  {
    key: 'floor_plans:delete',
    module: 'floor_plans',
    action: 'delete',
    description: 'Archive or remove unpublished floor plans',
  },
  {
    key: 'floor_plans:publish',
    module: 'floor_plans',
    action: 'publish',
    description: 'Publish validated draft floor plan versions as official layouts',
  },
  {
    key: 'floor_plans:export',
    module: 'floor_plans',
    action: 'export',
    description: 'Export floor plan vector layouts (SVG)',
  },

  // Module 06: Advanced Rack Management Engine
  {
    key: 'racks:read',
    module: 'racks',
    action: 'read',
    description: 'View racks, front/rear elevations, and occupancy snapshots',
  },
  {
    key: 'racks:create',
    module: 'racks',
    action: 'create',
    description: 'Provision physical racks and power/weight limits',
  },
  {
    key: 'racks:update',
    module: 'racks',
    action: 'update',
    description: 'Update rack configuration and capacity metadata',
  },
  { key: 'racks:delete', module: 'racks', action: 'delete', description: 'Decommission racks' },
  {
    key: 'racks:place',
    module: 'racks',
    action: 'place',
    description: 'Mount, reserve, or reposition equipment inside racks',
  },

  // Module 07: Asset Inventory Management
  {
    key: 'assets:read',
    module: 'assets',
    action: 'read',
    description: 'View serialized IT and facility assets',
  },
  {
    key: 'assets:create',
    module: 'assets',
    action: 'create',
    description: 'Register new physical assets and device models',
  },
  {
    key: 'assets:update',
    module: 'assets',
    action: 'update',
    description: 'Update asset attributes and lifecycle state',
  },
  {
    key: 'assets:delete',
    module: 'assets',
    action: 'delete',
    description: 'Decommission or dispose assets',
  },
  {
    key: 'assets:move',
    module: 'assets',
    action: 'move',
    description: 'Relocate assets across racks, rooms, or sites',
  },

  // Module 08: Hardware Component Management
  {
    key: 'components:read',
    module: 'components',
    action: 'read',
    description: 'View sub-asset BOM components (CPU, RAM, NIC, drives)',
  },
  {
    key: 'components:create',
    module: 'components',
    action: 'create',
    description: 'Add hardware components to assets',
  },
  {
    key: 'components:update',
    module: 'components',
    action: 'update',
    description: 'Modify component slots or serials',
  },
  {
    key: 'components:delete',
    module: 'components',
    action: 'delete',
    description: 'Remove hardware components from assets',
  },

  // Module 09: Client & Ownership Management
  {
    key: 'clients:read',
    module: 'clients',
    action: 'read',
    description: 'View colocation clients and asset ownership records',
  },
  {
    key: 'clients:create',
    module: 'clients',
    action: 'create',
    description: 'Create colocation/MSP client accounts',
  },
  {
    key: 'clients:update',
    module: 'clients',
    action: 'update',
    description: 'Update client profiles and contracts',
  },
  {
    key: 'clients:delete',
    module: 'clients',
    action: 'delete',
    description: 'Archive client accounts',
  },

  // Module 10: Electrical & Power Management
  {
    key: 'power:read',
    module: 'power',
    action: 'read',
    description: 'View power feeds, UPS, PDUs, circuits, and telemetry',
  },
  {
    key: 'power:create',
    module: 'power',
    action: 'create',
    description: 'Create power feeds, PDUs, and power links',
  },
  {
    key: 'power:update',
    module: 'power',
    action: 'update',
    description: 'Update power topology and circuit allocations',
  },
  {
    key: 'power:delete',
    module: 'power',
    action: 'delete',
    description: 'Remove power links or decommission PDUs',
  },

  // Module 11: Network & Cable Management
  {
    key: 'network:read',
    module: 'network',
    action: 'read',
    description: 'View ports, cables, patch traces, VLANs, and IPAM',
  },
  {
    key: 'network:create',
    module: 'network',
    action: 'create',
    description: 'Create cables, ports, VLANs, and IP allocations',
  },
  {
    key: 'network:update',
    module: 'network',
    action: 'update',
    description: 'Modify patch terminations and IP assignments',
  },
  {
    key: 'network:delete',
    module: 'network',
    action: 'delete',
    description: 'Disconnect cables or release IP allocations',
  },

  // Module 12: Warranty, AMC & EOL Management
  {
    key: 'lifecycle:read',
    module: 'lifecycle',
    action: 'read',
    description: 'View warranties, AMCs, and EOS/EOL advisories',
  },
  {
    key: 'lifecycle:create',
    module: 'lifecycle',
    action: 'create',
    description: 'Create support contracts and warranty records',
  },
  {
    key: 'lifecycle:update',
    module: 'lifecycle',
    action: 'update',
    description: 'Update support renewals and lifecycle notices',
  },

  // Module 13: QR Code & Barcode Management
  {
    key: 'labels:read',
    module: 'labels',
    action: 'read',
    description: 'View QR/barcode asset tags and scan history',
  },
  {
    key: 'labels:generate',
    module: 'labels',
    action: 'generate',
    description: 'Generate printable QR/barcode labels',
  },
  {
    key: 'labels:scan',
    module: 'labels',
    action: 'scan',
    description: 'Record mobile field verification scans',
  },

  // Module 14: Maintenance & Work Orders
  {
    key: 'maintenance:read',
    module: 'maintenance',
    action: 'read',
    description: 'View preventive maintenance plans and work orders',
  },
  {
    key: 'maintenance:create',
    module: 'maintenance',
    action: 'create',
    description: 'Create work orders and maintenance tasks',
  },
  {
    key: 'maintenance:update',
    module: 'maintenance',
    action: 'update',
    description: 'Execute work order checklists and log technician notes',
  },
  {
    key: 'maintenance:approve',
    module: 'maintenance',
    action: 'approve',
    description: 'Approve maintenance completion and sign-off',
  },

  // Module 15: Incident & Change Management
  {
    key: 'incidents:read',
    module: 'incidents',
    action: 'read',
    description: 'View operational incidents and root-cause records',
  },
  {
    key: 'incidents:create',
    module: 'incidents',
    action: 'create',
    description: 'Open operational incidents',
  },
  {
    key: 'incidents:manage',
    module: 'incidents',
    action: 'manage',
    description: 'Triage, assign, escalate, and resolve incidents',
  },
  {
    key: 'changes:read',
    module: 'changes',
    action: 'read',
    description: 'View change requests (RFCs) and dependency impact graphs',
  },
  {
    key: 'changes:create',
    module: 'changes',
    action: 'create',
    description: 'Submit change requests (RFCs)',
  },
  {
    key: 'changes:approve',
    module: 'changes',
    action: 'approve',
    description: 'Approve or reject CAB change requests',
  },

  // Module 16: Client Portal
  {
    key: 'portal:read',
    module: 'portal',
    action: 'read',
    description: 'View scoped colocation client portal resources',
  },
  {
    key: 'portal:tickets:create',
    module: 'portal',
    action: 'tickets:create',
    description: 'Submit remote-hands or support tickets from client portal',
  },

  // Module 17: Procurement & Vendor Management
  {
    key: 'procurement:read',
    module: 'procurement',
    action: 'read',
    description: 'View vendors, purchase orders, and goods receipts',
  },
  {
    key: 'procurement:create',
    module: 'procurement',
    action: 'create',
    description: 'Create purchase orders and receive goods',
  },
  {
    key: 'procurement:approve',
    module: 'procurement',
    action: 'approve',
    description: 'Approve purchase orders and vendor onboarding',
  },

  // Module 18: Spare Parts, Repair & ITAD
  {
    key: 'spares:read',
    module: 'spares',
    action: 'read',
    description: 'View spare parts stock and warehouse levels',
  },
  {
    key: 'spares:manage',
    module: 'spares',
    action: 'manage',
    description: 'Issue, replenish, or transfer spare parts and RMAs',
  },
  {
    key: 'itad:read',
    module: 'itad',
    action: 'read',
    description: 'View ITAD disposal batches and wipe certificates',
  },
  {
    key: 'itad:approve',
    module: 'itad',
    action: 'approve',
    description: 'Approve certified IT asset disposition',
  },

  // Module 19: Financial & Commercial Management
  {
    key: 'billing:read',
    module: 'billing',
    action: 'read',
    description: 'View commercial rate cards, usage meters, and invoices',
  },
  {
    key: 'billing:manage',
    module: 'billing',
    action: 'manage',
    description: 'Manage commercial pricing schedules and issue invoices',
  },

  // Module 20: AI Intelligence Center
  {
    key: 'AI:read',
    module: 'AI',
    action: 'read',
    description: 'View AI extraction jobs and staged review proposals',
  },
  {
    key: 'AI:execute',
    module: 'AI',
    action: 'execute',
    description: 'Trigger AI document and rack vision analysis jobs',
  },
  {
    key: 'AI:approve',
    module: 'AI',
    action: 'approve',
    description: 'Approve or reject AI review proposals into inventory',
  },

  // Module 21: Reporting & Business Intelligence
  {
    key: 'reports:read',
    module: 'reports',
    action: 'read',
    description: 'View operational, capacity, and compliance reports',
  },
  {
    key: 'reports:export',
    module: 'reports',
    action: 'export',
    description: 'Export CSV, XLSX, and PDF reports',
  },

  // Module 22: Audit, Security & Compliance Center
  {
    key: 'audit:read',
    module: 'audit',
    action: 'read',
    description: 'Inspect immutable security and operational audit logs',
  },
  {
    key: 'compliance:manage',
    module: 'compliance',
    action: 'manage',
    description: 'Manage compliance frameworks and access reviews',
  },

  // Module 23: SaaS Subscription & Billing
  {
    key: 'subscription:read',
    module: 'subscription',
    action: 'read',
    description: 'View organization SaaS plan and quota consumption',
  },
  {
    key: 'subscription:manage',
    module: 'subscription',
    action: 'manage',
    description: 'Manage tenant subscription tier and billing profile',
  },

  // Module 24: Integrations & Automation
  {
    key: 'integrations:read',
    module: 'integrations',
    action: 'read',
    description: 'View webhooks, ITSM connectors, and automation rules',
  },
  {
    key: 'integrations:manage',
    module: 'integrations',
    action: 'manage',
    description: 'Configure webhooks, external connectors, and automation rules',
  },

  // Module 25: Digital Twin & Energy Intelligence
  {
    key: 'digital_twin:read',
    module: 'digital_twin',
    action: 'read',
    description: 'View thermal zones, PUE analytics, and stranded capacity',
  },
  {
    key: 'digital_twin:simulate',
    module: 'digital_twin',
    action: 'simulate',
    description: 'Run what-if capacity and failure-domain simulations',
  },
] as const;

export type PermissionKey = (typeof DCAM_PERMISSION_CATALOG)[number]['key'];

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = DCAM_PERMISSION_CATALOG.map(
  (entry) => entry.key,
);

export const SYSTEM_ROLE_SLUGS = {
  ORGANIZATION_OWNER: 'organization_owner',
  ORGANIZATION_ADMIN: 'organization_admin',
  DATA_CENTER_MANAGER: 'data_center_manager',
  FACILITY_ADMIN: 'facility_admin',
  OPERATIONS_MANAGER: 'operations_manager',
  NOC_ENGINEER: 'noc_engineer',
  ON_SITE_TECHNICIAN: 'on_site_technician',
  AUDITOR: 'auditor',
  READ_ONLY_USER: 'read_only_user',
  CLIENT_ADMIN: 'client_admin',
  CLIENT_VIEWER: 'client_viewer',
} as const;

export type SystemRoleSlug = (typeof SYSTEM_ROLE_SLUGS)[keyof typeof SYSTEM_ROLE_SLUGS];

export interface SystemRoleTemplate {
  readonly slug: SystemRoleSlug;
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly PermissionKey[];
}

export const SYSTEM_ROLE_TEMPLATES: readonly SystemRoleTemplate[] = [
  {
    slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
    name: 'Organization Owner',
    description:
      'Full tenant control across all DCAM organization, facility, commercial, and security capabilities.',
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_ADMIN,
    name: 'Organization Administrator',
    description:
      'Manages users, RBAC roles, facilities, assets, operations, integrations, and security compliance.',
    permissions: ALL_PERMISSION_KEYS.filter((key) => key !== 'subscription:manage'),
  },
  {
    slug: SYSTEM_ROLE_SLUGS.DATA_CENTER_MANAGER,
    name: 'Data Center Manager',
    description:
      'Full oversight of sites, floor plans, racks, assets, power, network, maintenance, changes, and capacity intelligence.',
    permissions: [
      'dashboard:read',
      'dashboard:manage',
      'organization:read',
      'users:read',
      'sites:read',
      'sites:create',
      'sites:update',
      'sites:manage',
      'sites:suspend',
      'sites:archive',
      'sites:contacts:read',
      'buildings:read',
      'buildings:create',
      'buildings:update',
      'floors:read',
      'floors:create',
      'floors:update',
      'rooms:read',
      'rooms:create',
      'rooms:update',
      'rows:read',
      'rows:create',
      'rows:update',
      'floor_plans:read',
      'floor_plans:create',
      'floor_plans:update',
      'floor_plans:delete',
      'floor_plans:publish',
      'floor_plans:export',
      'racks:read',
      'racks:create',
      'racks:update',
      'racks:place',
      'assets:read',
      'assets:create',
      'assets:update',
      'assets:move',
      'components:read',
      'components:create',
      'components:update',
      'clients:read',
      'power:read',
      'power:create',
      'power:update',
      'network:read',
      'network:create',
      'network:update',
      'lifecycle:read',
      'lifecycle:create',
      'lifecycle:update',
      'labels:read',
      'labels:generate',
      'labels:scan',
      'maintenance:read',
      'maintenance:create',
      'maintenance:update',
      'maintenance:approve',
      'incidents:read',
      'incidents:create',
      'incidents:manage',
      'changes:read',
      'changes:create',
      'changes:approve',
      'spares:read',
      'spares:manage',
      'AI:read',
      'AI:execute',
      'AI:approve',
      'reports:read',
      'reports:export',
      'digital_twin:read',
      'digital_twin:simulate',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.FACILITY_ADMIN,
    name: 'Facility Administrator',
    description:
      'Administers sites, halls, floor plans, racks, electrical power infrastructure, and facility maintenance.',
    permissions: [
      'dashboard:read',
      'sites:read',
      'sites:create',
      'sites:update',
      'sites:manage',
      'sites:suspend',
      'sites:contacts:read',
      'buildings:read',
      'buildings:create',
      'buildings:update',
      'floors:read',
      'floors:create',
      'floors:update',
      'rooms:read',
      'rooms:create',
      'rooms:update',
      'rows:read',
      'rows:create',
      'rows:update',
      'floor_plans:read',
      'floor_plans:create',
      'floor_plans:update',
      'floor_plans:publish',
      'floor_plans:export',
      'racks:read',
      'racks:create',
      'racks:update',
      'racks:place',
      'assets:read',
      'power:read',
      'power:create',
      'power:update',
      'lifecycle:read',
      'labels:read',
      'labels:generate',
      'maintenance:read',
      'maintenance:create',
      'maintenance:update',
      'incidents:read',
      'incidents:create',
      'changes:read',
      'changes:create',
      'reports:read',
      'digital_twin:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.OPERATIONS_MANAGER,
    name: 'Operations Manager',
    description:
      'Leads incident response, change approvals, maintenance workflows, and operational reporting.',
    permissions: [
      'dashboard:read',
      'sites:read',
      'sites:contacts:read',
      'buildings:read',
      'floors:read',
      'rooms:read',
      'rows:read',
      'floor_plans:read',
      'floor_plans:export',
      'racks:read',
      'assets:read',
      'components:read',
      'clients:read',
      'power:read',
      'network:read',
      'lifecycle:read',
      'labels:read',
      'maintenance:read',
      'maintenance:create',
      'maintenance:update',
      'maintenance:approve',
      'incidents:read',
      'incidents:create',
      'incidents:manage',
      'changes:read',
      'changes:create',
      'changes:approve',
      'spares:read',
      'procurement:read',
      'AI:read',
      'AI:execute',
      'reports:read',
      'reports:export',
      'digital_twin:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.NOC_ENGINEER,
    name: 'NOC Engineer',
    description:
      'Monitors infrastructure telemetry, manages incidents, updates network/power states, and submits change requests.',
    permissions: [
      'dashboard:read',
      'sites:read',
      'buildings:read',
      'floors:read',
      'rooms:read',
      'rows:read',
      'floor_plans:read',
      'racks:read',
      'assets:read',
      'components:read',
      'power:read',
      'power:update',
      'network:read',
      'network:update',
      'labels:read',
      'labels:scan',
      'maintenance:read',
      'maintenance:create',
      'incidents:read',
      'incidents:create',
      'incidents:manage',
      'changes:read',
      'changes:create',
      'reports:read',
      'digital_twin:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.ON_SITE_TECHNICIAN,
    name: 'On-Site Technician',
    description:
      'Executes physical rack placements, asset moves, cabling tasks, QR scans, and field work orders.',
    permissions: [
      'dashboard:read',
      'sites:read',
      'buildings:read',
      'floors:read',
      'rooms:read',
      'rows:read',
      'floor_plans:read',
      'racks:read',
      'racks:place',
      'assets:read',
      'assets:move',
      'components:read',
      'components:update',
      'power:read',
      'network:read',
      'network:update',
      'labels:read',
      'labels:generate',
      'labels:scan',
      'maintenance:read',
      'maintenance:create',
      'maintenance:update',
      'incidents:read',
      'incidents:create',
      'spares:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.AUDITOR,
    name: 'Auditor',
    description:
      'Read-only access across inventory, security audit trails, compliance evidence, billing, and reports.',
    permissions: [
      'dashboard:read',
      'organization:read',
      'users:read',
      'roles:read',
      'sites:read',
      'buildings:read',
      'floors:read',
      'rooms:read',
      'rows:read',
      'floor_plans:read',
      'floor_plans:export',
      'racks:read',
      'assets:read',
      'components:read',
      'clients:read',
      'power:read',
      'network:read',
      'lifecycle:read',
      'labels:read',
      'maintenance:read',
      'incidents:read',
      'changes:read',
      'procurement:read',
      'spares:read',
      'itad:read',
      'billing:read',
      'AI:read',
      'reports:read',
      'reports:export',
      'audit:read',
      'subscription:read',
      'integrations:read',
      'digital_twin:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.READ_ONLY_USER,
    name: 'Read-Only User',
    description:
      'Standard read-only operational visibility with zero administrative, audit, or mutation capabilities.',
    permissions: [
      'dashboard:read',
      'sites:read',
      'buildings:read',
      'floors:read',
      'rooms:read',
      'rows:read',
      'floor_plans:read',
      'racks:read',
      'assets:read',
      'components:read',
      'power:read',
      'network:read',
      'maintenance:read',
      'incidents:read',
      'reports:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.CLIENT_ADMIN,
    name: 'Client Administrator',
    description:
      'Colocation/MSP customer administrator scoped strictly to client-owned portal assets, tickets, and billing.',
    permissions: [
      'portal:read',
      'portal:tickets:create',
      'racks:read',
      'assets:read',
      'power:read',
      'maintenance:read',
      'billing:read',
      'reports:read',
    ],
  },
  {
    slug: SYSTEM_ROLE_SLUGS.CLIENT_VIEWER,
    name: 'Client Viewer',
    description:
      'Read-only colocation/MSP portal viewer scoped strictly to client-allocated space and assets.',
    permissions: ['portal:read', 'racks:read', 'assets:read', 'reports:read'],
  },
] as const;

export const RoleSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/, 'Role slug must be lowercase snake_case.');

export const CreateCustomRoleRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: RoleSlugSchema,
    description: z.string().trim().min(4).max(500),
    permissionKeys: z.array(z.string().min(3)).min(1),
  })
  .strict();

export type CreateCustomRoleRequest = z.infer<typeof CreateCustomRoleRequestSchema>;

export const AssignMembershipRolesRequestSchema = z
  .object({
    roleIds: z.array(z.uuid()).min(1).max(20),
  })
  .strict();

export type AssignMembershipRolesRequest = z.infer<typeof AssignMembershipRolesRequestSchema>;

export const PermissionSummarySchema = z.object({
  id: z.uuid(),
  permissionKey: z.string(),
  module: z.string(),
  action: z.string(),
  description: z.string(),
});

export type PermissionSummary = z.infer<typeof PermissionSummarySchema>;

export const RoleSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid().nullable(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  scope: z.enum(['SYSTEM', 'TENANT']),
  isSystemRole: z.boolean(),
  permissionKeys: z.array(z.string()),
});

export type RoleSummary = z.infer<typeof RoleSummarySchema>;
