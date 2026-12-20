'use client';

import type {
  FloorPlanMeasurementUnit,
  FloorPlanSummary,
  FloorPlanVersionSummary,
} from '@dcam/contracts';
import {
  CheckCircle2,
  Download,
  GitBranch,
  Grid,
  History,
  Magnet,
  Maximize2,
  Redo2,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FloorPlanSaveStatus } from '../floor-plan-editor.types';

interface FloorPlanToolbarProps {
  readonly floorPlan: FloorPlanSummary;
  readonly activeVersion: FloorPlanVersionSummary;
  readonly versions: readonly FloorPlanVersionSummary[];
  readonly unit: FloorPlanMeasurementUnit;
  readonly gridEnabled: boolean;
  readonly snapEnabled: boolean;
  readonly gridSizeMeters: number;
  readonly zoomPercent: number;
  readonly dirty: boolean;
  readonly saveStatus: FloorPlanSaveStatus;
  readonly canEdit: boolean;
  readonly canPublish: boolean;
  readonly canExport: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly validationErrorCount: number;
  readonly validationWarningCount: number;
  readonly autoSaveEnabled: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onSaveDraft: () => void;
  readonly onToggleAutoSave: (enabled: boolean) => void;
  readonly onOpenPublish: () => void;
  readonly onOpenHistory: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenValidation: () => void;
  readonly onCreateNewDraft: () => void;
  readonly onSelectVersion: (versionId: string) => void;
  readonly onExportSvg: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onFitToScreen: () => void;
  readonly onResetView: () => void;
  readonly onToggleGrid: () => void;
  readonly onToggleSnap: () => void;
  readonly onGridSizeChange: (meters: number) => void;
  readonly onUnitChange: (unit: FloorPlanMeasurementUnit) => void;
  readonly isSaving: boolean;
  readonly isExporting: boolean;
  readonly isCreatingDraft: boolean;
}

export function FloorPlanToolbar({
  floorPlan,
  activeVersion,
  versions,
  unit,
  gridEnabled,
  snapEnabled,
  gridSizeMeters,
  zoomPercent,
  dirty,
  saveStatus,
  canEdit,
  canPublish,
  canExport,
  canUndo,
  canRedo,
  validationErrorCount,
  validationWarningCount,
  autoSaveEnabled,
  onUndo,
  onRedo,
  onSaveDraft,
  onToggleAutoSave,
  onOpenPublish,
  onOpenHistory,
  onOpenSettings,
  onOpenValidation,
  onCreateNewDraft,
  onSelectVersion,
  onExportSvg,
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  onResetView,
  onToggleGrid,
  onToggleSnap,
  onGridSizeChange,
  onUnitChange,
  isSaving,
  isExporting,
  isCreatingDraft,
}: FloorPlanToolbarProps) {
  const isDraft = activeVersion.status === 'DRAFT';

  const statusBadgeVariant =
    activeVersion.status === 'PUBLISHED'
      ? 'healthy'
      : activeVersion.status === 'DRAFT'
        ? 'warning'
        : 'muted';

  const saveIndicator = () => {
    if (saveStatus === 'saving' || isSaving) {
      return <Badge variant="secondary">Saving draft...</Badge>;
    }
    if (saveStatus === 'conflict') {
      return (
        <Badge variant="outline" className="border-red-500 text-red-600 dark:text-red-300">
          Version Conflict
        </Badge>
      );
    }
    if (saveStatus === 'error') {
      return (
        <Badge variant="outline" className="border-red-500 text-red-600 dark:text-red-300">
          Save Failed
        </Badge>
      );
    }
    if (dirty) {
      return <Badge variant="warning">Unsaved changes</Badge>;
    }
    if (saveStatus === 'saved') {
      return (
        <Badge variant="healthy" className="gap-1">
          <CheckCircle2 className="h-3 w-3" />
          <span>Saved</span>
        </Badge>
      );
    }
    return null;
  };

  return (
    <div className="space-y-2 rounded-lg border border-border bg-card p-3 shadow-xs">
      {/* Row 1: Plan Identity, Facility Context, Version Status & Primary Lifecycle Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold tracking-tight">{floorPlan.name}</h1>
            <Badge variant={statusBadgeVariant}>
              v{activeVersion.versionNumber} · {activeVersion.status}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">
              rev {activeVersion.revision}
            </span>
            {isDraft ? saveIndicator() : null}
          </div>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {floorPlan.siteName} / {floorPlan.buildingName} / {floorPlan.floorName} (
            {floorPlan.floorCode})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="fp-version-select">
            Select floor plan version
          </label>
          <select
            id="fp-version-select"
            aria-label="Select floor plan version"
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
            value={activeVersion.id}
            onChange={(e) => onSelectVersion(e.target.value)}
          >
            {versions.map((ver) => (
              <option key={ver.id} value={ver.id}>
                v{ver.versionNumber} ({ver.status})
              </option>
            ))}
          </select>

          <Button type="button" variant="outline" size="sm" onClick={onOpenHistory}>
            <History className="h-3.5 w-3.5" />
            <span>History</span>
          </Button>

          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenSettings}
              aria-label="Floor plan settings"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Plan Setup</span>
            </Button>
          ) : null}

          {!isDraft && canEdit && floorPlan.status !== 'ARCHIVED' ? (
            <Button type="button" size="sm" disabled={isCreatingDraft} onClick={onCreateNewDraft}>
              <GitBranch className="h-3.5 w-3.5" />
              <span>{isCreatingDraft ? 'Creating Draft...' : 'Edit as New Draft'}</span>
            </Button>
          ) : null}

          {isDraft && canEdit ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!dirty || isSaving}
                onClick={onSaveDraft}
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Draft'}</span>
              </Button>
              {canPublish ? (
                <Button type="button" size="sm" onClick={onOpenPublish}>
                  <Send className="h-3.5 w-3.5" />
                  <span>Publish</span>
                </Button>
              ) : null}
            </>
          ) : null}

          {canExport ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isExporting}
              onClick={onExportSvg}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isExporting ? 'Exporting...' : 'Export SVG'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Row 2: Spatial Editor Controls (Undo/Redo, Zoom, Fit, Reset, Grid, Snap, Units, Validation) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isDraft && canEdit ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canUndo}
                onClick={onUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canRedo}
                onClick={onRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              <label className="ml-1 flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs">
                <input
                  type="checkbox"
                  checked={autoSaveEnabled}
                  onChange={(e) => onToggleAutoSave(e.target.checked)}
                />
                <span>Auto-save</span>
              </label>
            </>
          ) : (
            <Badge variant="muted">Read-Only View</Badge>
          )}

          <Button
            type="button"
            variant={validationErrorCount > 0 ? 'destructive' : 'outline'}
            size="sm"
            onClick={onOpenValidation}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {validationErrorCount > 0
                ? `${validationErrorCount} Error${validationErrorCount === 1 ? '' : 's'}`
                : validationWarningCount > 0
                  ? `${validationWarningCount} Warning${validationWarningCount === 1 ? '' : 's'}`
                  : 'Layout Valid'}
            </span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={gridEnabled ? 'secondary' : 'outline'}
            size="sm"
            onClick={onToggleGrid}
            aria-label="Toggle grid"
            title="Toggle Grid"
          >
            <Grid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Grid</span>
          </Button>

          {isDraft && canEdit ? (
            <Button
              type="button"
              variant={snapEnabled ? 'secondary' : 'outline'}
              size="sm"
              onClick={onToggleSnap}
              aria-label="Toggle snap to grid"
              title="Snap to Grid"
            >
              <Magnet className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Snap</span>
            </Button>
          ) : null}

          <select
            aria-label="Grid spacing"
            className="h-8 rounded-md border border-input bg-background px-2 font-mono text-xs"
            value={String(gridSizeMeters)}
            onChange={(e) => onGridSizeChange(Number(e.target.value))}
          >
            <option value="0.25">0.25m</option>
            <option value="0.5">0.50m</option>
            <option value="1">1.00m</option>
            <option value="2">2.00m</option>
          </select>

          <select
            aria-label="Measurement unit"
            className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium"
            value={unit}
            onChange={(e) => onUnitChange(e.target.value as FloorPlanMeasurementUnit)}
          >
            <option value="METERS">Meters (m)</option>
            <option value="FEET">Feet (ft)</option>
          </select>

          <div className="flex items-center gap-1 rounded-md border border-border bg-background p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={onZoomOut}
              aria-label="Zoom out"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span className="min-w-[44px] text-center font-mono text-xs">
              {Math.round(zoomPercent)}%
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={onZoomIn}
              aria-label="Zoom in"
              title="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onFitToScreen}
            title="Fit floor plan to screen"
            aria-label="Fit to screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Fit</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onResetView}
            title="Reset zoom and pan"
            aria-label="Reset view"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Reset</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
