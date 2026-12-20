'use client';

import {
  type BulkUpdateFloorPlanElementsRequest,
  FLOOR_PLAN_ELEMENT_TYPE_LABELS,
  type FloorPlanElementType,
  type FloorPlanFacilityContextPayload,
  type FloorPlanMeasurementUnit,
  type SpatialElementInput,
  type UpdateFloorPlanRequest,
  roundMeters,
  validateFloorPlanLayout,
} from '@dcam/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Info } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { FacilityTenantGate } from '@/features/facilities/components/FacilityTenantGate';
import { ApiClientError } from '@/lib/api-client';
import {
  type DraftElement,
  type EditorHistoryState,
  type EditorToolMode,
  commitSnapshot,
  createDefaultElement,
  createInitialHistoryState,
  duplicateElements,
  generateClientUuid,
  redoHistory,
  translateElement,
  undoHistory,
} from '../floor-plan-editor.state';
import type { FloorPlanSaveStatus } from '../floor-plan-editor.types';
import {
  bulkSaveFloorPlanElements,
  createFloorPlanVersion,
  exportFloorPlanVersionSvg,
  fetchFloorPlanDetail,
  fetchFloorPlanFacilityContext,
  fetchFloorPlanVersionDetail,
  floorPlanKeys,
  publishFloorPlanVersion,
  restoreFloorPlanDraft,
  updateFloorPlan,
} from '../floor-plans-api';
import { type CanvasViewBox, FloorPlanCanvas } from './FloorPlanCanvas';
import {
  FloorPlanSettingsDialog,
  PublishFloorPlanDialog,
  RoomPickerDialog,
  VersionHistoryDialog,
} from './FloorPlanDialogs';
import { RowPickerDialog } from './FloorPlanDialogs';
import { FloorPlanPalette } from './FloorPlanPalette';
import { FloorPlanPropertiesPanel } from './FloorPlanPropertiesPanel';
import { FloorPlanToolbar } from './FloorPlanToolbar';

function toSpatialCandidate(el: DraftElement): SpatialElementInput {
  return {
    id: el.id,
    elementType: el.elementType,
    shapeType: el.shapeType,
    name: el.name,
    roomId: el.roomId,
    rowId: el.rowId,
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    geometryJson: el.geometryJson,
    isVisible: el.isVisible,
    metadataJson: el.metadataJson,
  };
}

function fitViewBoxForPlan(widthMeters: number, heightMeters: number): CanvasViewBox {
  const padX = Math.max(1.5, widthMeters * 0.08);
  const padY = Math.max(1.5, heightMeters * 0.08);
  return {
    x: roundMeters(-padX),
    y: roundMeters(-padY),
    w: roundMeters(widthMeters + padX * 2),
    h: roundMeters(heightMeters + padY * 2),
  };
}

export function FloorPlanEditorView({ floorPlanId }: { floorPlanId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const tenantId = authState?.activeTenantId ?? null;

  const canEdit = hasPermission('floor_plans:update');
  const canPublish = hasPermission('floor_plans:publish');
  const canExport = hasPermission('floor_plans:export');

  const [selectedVersionId, setSelectedVersionId] = React.useState<string | null>(null);
  const [unitOverride, setUnitOverride] = React.useState<FloorPlanMeasurementUnit | null>(null);
  const [gridEnabled, setGridEnabled] = React.useState(true);
  const [snapEnabled, setSnapEnabled] = React.useState(true);
  const [gridSizeOverride, setGridSizeOverride] = React.useState<number | null>(null);
  const [activeTool, setActiveTool] = React.useState<EditorToolMode>('SELECT');
  const [autoSaveEnabled, setAutoSaveEnabled] = React.useState(false);

  const [history, setHistory] = React.useState<EditorHistoryState>(() =>
    createInitialHistoryState([]),
  );
  const [serverRevision, setServerRevision] = React.useState(1);
  const [saveStatus, setSaveStatus] = React.useState<FloorPlanSaveStatus>('idle');
  const [banner, setBanner] = React.useState<{
    tone: 'info' | 'success' | 'warning' | 'error';
    title: string;
    description?: string;
  } | null>(null);

  const [viewBoxOverride, setViewBoxOverride] = React.useState<CanvasViewBox | null>(null);

  const [roomPickerOpen, setRoomPickerOpen] = React.useState(false);
  const [rowPickerOpen, setRowPickerOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [validationOpen, setValidationOpen] = React.useState(false);

  const planQuery = useQuery({
    queryKey: floorPlanKeys.detail(tenantId, floorPlanId),
    queryFn: ({ signal }) => fetchFloorPlanDetail(floorPlanId, signal),
    enabled: Boolean(tenantId && hasPermission('floor_plans:read')),
  });

  const facilityQuery = useQuery({
    queryKey: floorPlanKeys.facilityContext(tenantId, floorPlanId),
    queryFn: ({ signal }) => fetchFloorPlanFacilityContext(floorPlanId, signal),
    enabled: Boolean(tenantId && hasPermission('floor_plans:read')),
  });

  // Determine default version: published if present (read-only safety), else latest draft/version
  const effectiveVersionId = React.useMemo(() => {
    const fp = planQuery.data;
    if (!fp) return selectedVersionId;
    if (selectedVersionId && fp.versions.some((v) => v.id === selectedVersionId)) {
      return selectedVersionId;
    }
    return fp.publishedVersionId ?? fp.latestDraftVersionId ?? fp.versions[0]?.id ?? null;
  }, [planQuery.data, selectedVersionId]);

  const versionQuery = useQuery({
    queryKey: floorPlanKeys.versionDetail(tenantId, effectiveVersionId ?? 'none'),
    queryFn: ({ signal }) => fetchFloorPlanVersionDetail(effectiveVersionId!, signal),
    enabled: Boolean(tenantId && effectiveVersionId && hasPermission('floor_plans:read')),
  });

  const loadedVersionKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const vd = versionQuery.data;
    if (!vd) return;
    const syncKey = `${vd.version.id}:${vd.version.revision}`;
    if (loadedVersionKeyRef.current !== syncKey && !history.dirty) {
      loadedVersionKeyRef.current = syncKey;
      setHistory(createInitialHistoryState(vd.elements));
      setServerRevision(vd.version.revision);
      setSaveStatus('idle');
    }
  }, [history.dirty, versionQuery.data]);

  const floorPlan = versionQuery.data?.floorPlan ?? planQuery.data;
  const unit = unitOverride ?? planQuery.data?.measurementUnit ?? 'METERS';
  const gridSizeMeters = gridSizeOverride ?? planQuery.data?.gridSizeMeters ?? 1;
  const viewBox = React.useMemo(
    () =>
      viewBoxOverride ??
      (floorPlan
        ? fitViewBoxForPlan(floorPlan.widthMeters, floorPlan.heightMeters)
        : { x: -2, y: -2, w: 44, h: 29 }),
    [floorPlan, viewBoxOverride],
  );
  const setViewBox = React.useCallback(
    (updater: CanvasViewBox | ((prev: CanvasViewBox) => CanvasViewBox)) => {
      setViewBoxOverride((prevOverride) => {
        const base =
          prevOverride ??
          (floorPlan
            ? fitViewBoxForPlan(floorPlan.widthMeters, floorPlan.heightMeters)
            : { x: -2, y: -2, w: 44, h: 29 });
        return typeof updater === 'function' ? updater(base) : updater;
      });
    },
    [floorPlan],
  );
  const activeVersion = versionQuery.data?.version;
  const isDraft = activeVersion?.status === 'DRAFT';
  const readOnly = !canEdit || !isDraft;

  const liveValidation = React.useMemo(() => {
    if (!floorPlan) {
      return { valid: true, errors: [], warnings: [] };
    }
    return validateFloorPlanLayout(
      { widthMeters: floorPlan.widthMeters, heightMeters: floorPlan.heightMeters },
      history.present.map(toSpatialCandidate),
    );
  }, [floorPlan, history.present]);

  const saveDraftMutation = useMutation({
    mutationFn: async (params: {
      versionId: string;
      expectedRevision: number;
      elements: DraftElement[];
      deleteIds: string[];
    }) => {
      const payload: BulkUpdateFloorPlanElementsRequest = {
        expectedRevision: params.expectedRevision,
        deleteIds: params.deleteIds,
        upserts: params.elements.map((el) => ({
          id: el.id,
          elementType: el.elementType,
          shapeType: el.shapeType,
          name: el.name,
          roomId: el.roomId,
          rowId: el.rowId,
          x: el.x,
          y: el.y,
          width: el.width,
          height: el.height,
          rotation: el.rotation,
          geometryJson: el.geometryJson,
          layer: el.layer,
          zIndex: el.zIndex,
          isVisible: el.isVisible,
          isLocked: el.isLocked,
          metadataJson: el.metadataJson,
        })),
      };
      return bulkSaveFloorPlanElements(params.versionId, payload);
    },
    onMutate: () => {
      setSaveStatus('saving');
    },
    onSuccess: async (res) => {
      loadedVersionKeyRef.current = `${res.versionId}:${res.revision}`;
      setServerRevision(res.revision);
      setHistory((prev) => ({
        ...createInitialHistoryState(res.elements),
        selectedIds: prev.selectedIds,
        clipboard: prev.clipboard,
        past: prev.past,
        future: prev.future,
      }));
      setSaveStatus('saved');
      setBanner({ tone: 'success', title: `Draft saved (revision ${res.revision}).` });
      await queryClient.invalidateQueries({
        queryKey: floorPlanKeys.detail(tenantId, floorPlanId),
      });
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.status === 409) {
        setSaveStatus('conflict');
        setBanner({
          tone: 'error',
          title: 'Version conflict detected',
          description: err.message,
        });
      } else {
        setSaveStatus('error');
        setBanner({
          tone: 'error',
          title: 'Unable to save draft',
          description: err instanceof ApiClientError ? err.message : 'Draft save failed.',
        });
      }
    },
  });

  const handleSaveDraft = React.useCallback(() => {
    if (!activeVersion || !isDraft || !canEdit) return;
    if (!liveValidation.valid) {
      setValidationOpen(true);
      setSaveStatus('error');
      setBanner({
        tone: 'error',
        title: 'Resolve spatial validation errors before saving',
        description: liveValidation.errors[0]?.message,
      });
      return;
    }
    saveDraftMutation.mutate({
      versionId: activeVersion.id,
      expectedRevision: serverRevision,
      elements: history.present,
      deleteIds: history.deletedServerIds,
    });
  }, [
    activeVersion,
    canEdit,
    history.deletedServerIds,
    history.present,
    isDraft,
    liveValidation.errors,
    liveValidation.valid,
    saveDraftMutation,
    serverRevision,
  ]);

  // Controlled debounced auto-save when explicitly toggled on
  React.useEffect(() => {
    if (!autoSaveEnabled || !history.dirty || !isDraft || !canEdit || !liveValidation.valid) {
      return;
    }
    if (saveDraftMutation.isPending || saveStatus === 'conflict') return;
    const timer = window.setTimeout(() => {
      void handleSaveDraft();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [
    autoSaveEnabled,
    canEdit,
    handleSaveDraft,
    history.dirty,
    isDraft,
    liveValidation.valid,
    saveDraftMutation.isPending,
    saveStatus,
  ]);

  const createDraftMutation = useMutation({
    mutationFn: () =>
      createFloorPlanVersion(floorPlanId, {
        sourceVersionId: activeVersion?.id,
        copyElements: true,
      }),
    onSuccess: async (created) => {
      loadedVersionKeyRef.current = `${created.version.id}:${created.version.revision}`;
      setSelectedVersionId(created.version.id);
      setHistory(createInitialHistoryState(created.elements));
      setServerRevision(created.version.revision);
      setSaveStatus('idle');
      setBanner({
        tone: 'success',
        title: `Created editable draft v${created.version.versionNumber}.`,
      });
      await queryClient.invalidateQueries({
        queryKey: floorPlanKeys.detail(tenantId, floorPlanId),
      });
    },
    onError: (err) => {
      setBanner({
        tone: 'error',
        title: 'Unable to create draft version',
        description: err instanceof ApiClientError ? err.message : 'Draft creation failed.',
      });
    },
  });

  const restoreDraftMutation = useMutation({
    mutationFn: (versionId: string) => restoreFloorPlanDraft(versionId, {}),
    onSuccess: async (restored) => {
      setHistoryOpen(false);
      loadedVersionKeyRef.current = `${restored.version.id}:${restored.version.revision}`;
      setSelectedVersionId(restored.version.id);
      setHistory(createInitialHistoryState(restored.elements));
      setServerRevision(restored.version.revision);
      setSaveStatus('idle');
      setBanner({
        tone: 'success',
        title: `Restored draft v${restored.version.versionNumber}.`,
      });
      await queryClient.invalidateQueries({
        queryKey: floorPlanKeys.detail(tenantId, floorPlanId),
      });
    },
    onError: (err) => {
      setBanner({
        tone: 'error',
        title: 'Unable to restore version',
        description: err instanceof ApiClientError ? err.message : 'Restore failed.',
      });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async (description?: string) => {
      if (!activeVersion) throw new Error('No active version.');
      let rev = serverRevision;
      if (history.dirty) {
        const saved = await bulkSaveFloorPlanElements(activeVersion.id, {
          expectedRevision: serverRevision,
          deleteIds: history.deletedServerIds,
          upserts: history.present.map((el) => ({
            id: el.id,
            elementType: el.elementType,
            shapeType: el.shapeType,
            name: el.name,
            roomId: el.roomId,
            rowId: el.rowId,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotation: el.rotation,
            geometryJson: el.geometryJson,
            layer: el.layer,
            zIndex: el.zIndex,
            isVisible: el.isVisible,
            isLocked: el.isLocked,
            metadataJson: el.metadataJson,
          })),
        });
        rev = saved.revision;
      }
      return publishFloorPlanVersion(activeVersion.id, {
        expectedRevision: rev,
        ...(description ? { description } : {}),
      });
    },
    onSuccess: async (published) => {
      setPublishOpen(false);
      loadedVersionKeyRef.current = `${published.version.id}:${published.version.revision}`;
      setHistory(createInitialHistoryState(published.elements));
      setServerRevision(published.version.revision);
      setSaveStatus('saved');
      setBanner({
        tone: 'success',
        title: `Published v${published.version.versionNumber} as official floor plan.`,
      });
      queryClient.setQueryData(
        floorPlanKeys.versionDetail(tenantId, published.version.id),
        published,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: floorPlanKeys.detail(tenantId, floorPlanId) }),
        queryClient.invalidateQueries({
          queryKey: floorPlanKeys.versionDetail(tenantId, published.version.id),
        }),
      ]);
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (payload: UpdateFloorPlanRequest) => updateFloorPlan(floorPlanId, payload),
    onSuccess: async (updated) => {
      setSettingsOpen(false);
      setUnitOverride(updated.measurementUnit);
      setGridSizeOverride(updated.gridSizeMeters);
      setBanner({ tone: 'success', title: `Floor plan "${updated.name}" updated.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: floorPlanKeys.detail(tenantId, floorPlanId) }),
        queryClient.invalidateQueries({
          queryKey: floorPlanKeys.versionDetail(tenantId, effectiveVersionId ?? 'none'),
        }),
      ]);
    },
  });

  const exportMutation = useMutation({
    mutationFn: () => exportFloorPlanVersionSvg(activeVersion!.id),
    onSuccess: (payload) => {
      const blob = new Blob([payload.svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = payload.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBanner({
        tone: 'success',
        title: `Exported ${payload.filename} (${payload.elementCount} visible elements).`,
      });
    },
    onError: (err) => {
      setBanner({
        tone: 'error',
        title: 'SVG export failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to export SVG.',
      });
    },
  });

  const handleDuplicateSelected = React.useCallback(() => {
    if (readOnly || history.selectedIds.length === 0) return;
    const sources = history.present.filter((e) => history.selectedIds.includes(e.id));
    const { created, skippedNames } = duplicateElements(sources, history.present, gridSizeMeters);
    if (created.length > 0) {
      setHistory((prev) =>
        commitSnapshot(
          prev,
          [...prev.present, ...created],
          created.map((c) => c.id),
        ),
      );
    }
    if (skippedNames.length > 0) {
      setBanner({
        tone: 'info',
        title: 'Linked Room/Row elements were not duplicated',
        description: `${skippedNames.join(', ')} map 1:1 to database facility records.`,
      });
    }
  }, [gridSizeMeters, history.present, history.selectedIds, readOnly]);

  const handleDeleteSelected = React.useCallback(() => {
    if (readOnly || history.selectedIds.length === 0) return;
    const delSet = new Set(history.selectedIds);
    const next = history.present
      .filter((e) => !delSet.has(e.id))
      .map((e) => {
        if (e.metadataJson?.linkedWallId && delSet.has(e.metadataJson.linkedWallId)) {
          const { linkedWallId: _removed, ...rest } = e.metadataJson;
          return {
            ...e,
            metadataJson: Object.keys(rest).length > 0 ? rest : null,
          };
        }
        return e;
      });
    setHistory((prev) => commitSnapshot(prev, next, []));
  }, [history.present, history.selectedIds, readOnly]);

  // Keyboard shortcuts
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft();
        return;
      }

      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (!readOnly) {
          setHistory((prev) => (e.shiftKey ? redoHistory(prev) : undoHistory(prev)));
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (!readOnly) setHistory((prev) => redoHistory(prev));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setHistory((prev) => ({
          ...prev,
          selectedIds: prev.present.filter((el) => el.isVisible).map((el) => el.id),
        }));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (history.selectedIds.length > 0) {
          const copied = history.present.filter(
            (el) =>
              history.selectedIds.includes(el.id) &&
              el.elementType !== 'ROOM' &&
              el.elementType !== 'ROW_OUTLINE',
          );
          setHistory((prev) => ({ ...prev, clipboard: copied }));
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (!readOnly && history.clipboard.length > 0) {
          e.preventDefault();
          let maxZ = history.present.reduce((m, el) => Math.max(m, el.zIndex), 0);
          const pasted = history.clipboard.map((src) => {
            maxZ += 1;
            const moved = translateElement(src, gridSizeMeters, gridSizeMeters);
            return {
              ...moved,
              id: generateClientUuid(),
              zIndex: maxZ,
              isLocked: false,
            };
          });
          setHistory((prev) =>
            commitSnapshot(
              prev,
              [...prev.present, ...pasted],
              pasted.map((p) => p.id),
            ),
          );
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!readOnly && history.selectedIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        setActiveTool('SELECT');
        setHistory((prev) => ({ ...prev, selectedIds: [] }));
        return;
      }
      if (e.key.toLowerCase() === 'v') {
        setActiveTool('SELECT');
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setActiveTool('PAN');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gridSizeMeters,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleSaveDraft,
    history.clipboard,
    history.present,
    history.selectedIds,
    readOnly,
  ]);

  const zoomPercent = floorPlan
    ? Math.max(10, Math.min(1000, ((floorPlan.widthMeters * 1.16) / viewBox.w) * 100))
    : 100;

  const handleZoomStep = React.useCallback(
    (factor: number, pivotMeters?: { x: number; y: number }) => {
      if (!floorPlan) return;
      setViewBox((prev) => {
        const nextW = Math.max(2, Math.min(floorPlan.widthMeters * 4, prev.w / factor));
        const nextH = Math.max(2, Math.min(floorPlan.heightMeters * 4, prev.h / factor));
        const px = pivotMeters ? pivotMeters.x : prev.x + prev.w / 2;
        const py = pivotMeters ? pivotMeters.y : prev.y + prev.h / 2;
        const ratioX = (px - prev.x) / prev.w;
        const ratioY = (py - prev.y) / prev.h;
        return {
          x: roundMeters(px - ratioX * nextW),
          y: roundMeters(py - ratioY * nextH),
          w: roundMeters(nextW),
          h: roundMeters(nextH),
        };
      });
    },
    [floorPlan],
  );

  const handlePlaceRoom = (room: FloorPlanFacilityContextPayload['rooms'][number]) => {
    if (!floorPlan || readOnly) return;
    const maxZ = history.present.reduce((m, e) => Math.max(m, e.zIndex), 0) + 1;
    const placedRooms = history.present.filter((e) => e.elementType === 'ROOM');
    const areaSide = room.areaSqm
      ? Math.max(4, Math.min(floorPlan.widthMeters * 0.4, Math.sqrt(Number(room.areaSqm))))
      : 8;
    const w = roundMeters(Math.min(floorPlan.widthMeters - 2, areaSide));
    const h = roundMeters(Math.min(floorPlan.heightMeters - 2, areaSide));

    const maxStartX = Math.max(0, floorPlan.widthMeters - w);
    const maxStartY = Math.max(0, floorPlan.heightMeters - h);
    let x = roundMeters(Math.min(1, maxStartX));
    let y = roundMeters(Math.min(1, maxStartY));

    const step = Math.max(1, gridSizeMeters);
    outer: for (let cy = 1; cy <= maxStartY + 1e-4; cy += step) {
      for (let cx = 1; cx <= maxStartX + 1e-4; cx += step) {
        const rx = roundMeters(Math.min(cx, maxStartX));
        const ry = roundMeters(Math.min(cy, maxStartY));
        const overlaps = placedRooms.some(
          (pr) =>
            rx < pr.x + pr.width - 0.05 &&
            rx + w > pr.x + 0.05 &&
            ry < pr.y + pr.height - 0.05 &&
            ry + h > pr.y + 0.05,
        );
        if (!overlaps) {
          x = rx;
          y = ry;
          break outer;
        }
      }
    }

    const el = createDefaultElement({
      elementType: 'ROOM',
      name: room.name,
      x,
      y,
      width: w,
      height: h,
      roomId: room.id,
      linkedRoomName: room.name,
      linkedRoomCode: room.roomCode,
      zIndex: maxZ,
    });
    setHistory((prev) => commitSnapshot(prev, [...prev.present, el], [el.id]));
    setActiveTool('SELECT');
  };

  const handlePlaceRow = (
    room: FloorPlanFacilityContextPayload['rooms'][number],
    row: FloorPlanFacilityContextPayload['rooms'][number]['rows'][number],
  ) => {
    if (!floorPlan || readOnly) return;
    const maxZ = history.present.reduce((m, e) => Math.max(m, e.zIndex), 0) + 1;
    const parentRoomEl = history.present.find(
      (e) => e.elementType === 'ROOM' && e.roomId === room.id,
    );
    const existingRowsInRoom = history.present.filter(
      (e) => e.elementType === 'ROW_OUTLINE' && e.roomId === room.id,
    ).length;

    const baseX = parentRoomEl ? parentRoomEl.x + 1 : 2;
    const baseY = parentRoomEl
      ? parentRoomEl.y + 1 + existingRowsInRoom * 2.2
      : 2 + existingRowsInRoom * 2.2;
    const w = parentRoomEl ? Math.max(2, Math.min(8, parentRoomEl.width - 2)) : 6;

    const el = createDefaultElement({
      elementType: 'ROW_OUTLINE',
      name: row.name,
      x: Math.min(baseX, Math.max(0, floorPlan.widthMeters - w)),
      y: Math.min(baseY, Math.max(0, floorPlan.heightMeters - 1.5)),
      width: w,
      height: 1.2,
      roomId: room.id,
      rowId: row.id,
      linkedRoomName: room.name,
      linkedRoomCode: room.roomCode,
      linkedRowName: row.name,
      linkedRowCode: row.rowCode,
      zIndex: maxZ,
    });
    setHistory((prev) => commitSnapshot(prev, [...prev.present, el], [el.id]));
    setActiveTool('SELECT');
  };

  const handleQuickPlace = (type: Exclude<FloorPlanElementType, 'ROOM' | 'ROW_OUTLINE'>) => {
    if (!floorPlan || readOnly) return;
    const maxZ = history.present.reduce((m, e) => Math.max(m, e.zIndex), 0) + 1;
    const count = history.present.filter((e) => e.elementType === type).length + 1;
    const el = createDefaultElement({
      elementType: type,
      name: `${FLOOR_PLAN_ELEMENT_TYPE_LABELS[type]} ${count}`,
      x: roundMeters(Math.max(1, floorPlan.widthMeters / 2 - 2)),
      y: roundMeters(Math.max(1, floorPlan.heightMeters / 2 - 1)),
      zIndex: maxZ,
    });
    setHistory((prev) => commitSnapshot(prev, [...prev.present, el], [el.id]));
    setActiveTool('SELECT');
  };

  const handleAlignSelected = (
    mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => {
    if (readOnly || history.selectedIds.length < 2) return;
    const selected = history.present.filter(
      (e) => history.selectedIds.includes(e.id) && !e.isLocked,
    );
    if (selected.length < 2) return;
    const minX = Math.min(...selected.map((e) => e.x));
    const maxX = Math.max(...selected.map((e) => e.x + e.width));
    const minY = Math.min(...selected.map((e) => e.y));
    const maxY = Math.max(...selected.map((e) => e.y + e.height));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const selectedIdSet = new Set(selected.map((e) => e.id));
    const next = history.present.map((el) => {
      if (!selectedIdSet.has(el.id)) return el;
      let dx = 0;
      let dy = 0;
      if (mode === 'left') dx = minX - el.x;
      if (mode === 'right') dx = maxX - (el.x + el.width);
      if (mode === 'centerX') dx = midX - (el.x + el.width / 2);
      if (mode === 'top') dy = minY - el.y;
      if (mode === 'bottom') dy = maxY - (el.y + el.height);
      if (mode === 'centerY') dy = midY - (el.y + el.height / 2);
      return translateElement(el, dx, dy);
    });
    setHistory((prev) => commitSnapshot(prev, next));
  };

  const handleContextAction = (
    action: 'duplicate' | 'front' | 'back' | 'lock' | 'hide' | 'resetRotation' | 'delete',
    elementId: string,
  ) => {
    if (readOnly) return;
    if (action === 'duplicate') {
      const target = history.present.find((e) => e.id === elementId);
      if (!target) return;
      const { created } = duplicateElements([target], history.present, gridSizeMeters);
      if (created.length > 0) {
        setHistory((prev) =>
          commitSnapshot(
            prev,
            [...prev.present, ...created],
            created.map((c) => c.id),
          ),
        );
      }
      return;
    }
    if (action === 'delete') {
      setHistory((prev) => {
        const next = prev.present.filter((e) => e.id !== elementId);
        return commitSnapshot(
          prev,
          next,
          prev.selectedIds.filter((id) => id !== elementId),
        );
      });
      return;
    }
    const maxZ = history.present.reduce((m, e) => Math.max(m, e.zIndex), 0);
    const minZ = history.present.reduce((m, e) => Math.min(m, e.zIndex), 0);
    const next = history.present.map((el) => {
      if (el.id !== elementId) return el;
      if (action === 'front') return { ...el, zIndex: maxZ + 1 };
      if (action === 'back') return { ...el, zIndex: minZ - 1 };
      if (action === 'lock') return { ...el, isLocked: !el.isLocked };
      if (action === 'hide') return { ...el, isVisible: false };
      if (action === 'resetRotation') return { ...el, rotation: 0 };
      return el;
    });
    setHistory((prev) => commitSnapshot(prev, next));
  };

  const placedRoomIds = React.useMemo(
    () =>
      new Set(
        history.present.filter((e) => e.elementType === 'ROOM' && e.roomId).map((e) => e.roomId!),
      ),
    [history.present],
  );

  const placedRowIds = React.useMemo(
    () =>
      new Set(
        history.present
          .filter((e) => e.elementType === 'ROW_OUTLINE' && e.rowId)
          .map((e) => e.rowId!),
      ),
    [history.present],
  );

  return (
    <AppShell
      appName="DCAM"
      mainClassName="mx-auto w-full max-w-[1600px] flex-1 p-3 sm:p-5"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Floor Plans', href: '/floor-plans' },
        ...(floorPlan
          ? [
              { label: floorPlan.siteName, href: `/sites/${floorPlan.siteId}` },
              {
                label: floorPlan.floorName,
                href: `/sites/${floorPlan.siteId}/buildings/${floorPlan.buildingId}/floors/${floorPlan.floorId}`,
              },
              { label: floorPlan.name },
            ]
          : [{ label: 'Editor' }]),
      ]}
    >
      <FacilityTenantGate requiredPermission="floor_plans:read">
        {planQuery.isPending || versionQuery.isPending ? (
          <LoadingState label="Loading interactive floor plan..." />
        ) : planQuery.error || versionQuery.error || !floorPlan || !activeVersion ? (
          <ErrorState
            title="Unable to load floor plan"
            message={
              planQuery.error instanceof ApiClientError
                ? planQuery.error.message
                : versionQuery.error instanceof ApiClientError
                  ? versionQuery.error.message
                  : 'Floor plan could not be loaded.'
            }
            onRetry={() => {
              void planQuery.refetch();
              void versionQuery.refetch();
            }}
          />
        ) : (
          <div className="space-y-3">
            {banner ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex-1">
                  <NotificationBanner
                    tone={banner.tone}
                    title={banner.title}
                    description={banner.description}
                  />
                </div>
                {saveStatus === 'conflict' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      loadedVersionKeyRef.current = null;
                      setHistory((prev) => ({ ...prev, dirty: false }));
                      void versionQuery.refetch();
                    }}
                  >
                    Reload Latest Server Version
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* Mobile Viewer Advisory */}
            <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-900 lg:hidden dark:text-sky-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Viewing floor plan in responsive mode. Precision CAD dragging, resizing, and room
                arrangement are optimized for desktop monitors.
              </span>
            </div>

            <FloorPlanToolbar
              floorPlan={floorPlan}
              activeVersion={activeVersion}
              versions={planQuery.data?.versions ?? [activeVersion]}
              unit={unit}
              gridEnabled={gridEnabled}
              snapEnabled={snapEnabled}
              gridSizeMeters={gridSizeMeters}
              zoomPercent={zoomPercent}
              dirty={history.dirty}
              saveStatus={saveStatus}
              canEdit={canEdit}
              canPublish={canPublish}
              canExport={canExport}
              canUndo={history.past.length > 0}
              canRedo={history.future.length > 0}
              validationErrorCount={liveValidation.errors.length}
              validationWarningCount={liveValidation.warnings.length}
              autoSaveEnabled={autoSaveEnabled}
              onUndo={() => setHistory((prev) => undoHistory(prev))}
              onRedo={() => setHistory((prev) => redoHistory(prev))}
              onSaveDraft={() => void handleSaveDraft()}
              onToggleAutoSave={setAutoSaveEnabled}
              onOpenPublish={() => {
                publishMutation.reset();
                setPublishOpen(true);
              }}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenSettings={() => {
                updateSettingsMutation.reset();
                setSettingsOpen(true);
              }}
              onOpenValidation={() => setValidationOpen(true)}
              onCreateNewDraft={() => createDraftMutation.mutate()}
              onSelectVersion={(vid) => {
                if (
                  history.dirty &&
                  typeof window !== 'undefined' &&
                  !window.confirm('Discard unsaved local edits and switch version?')
                ) {
                  return;
                }
                loadedVersionKeyRef.current = null;
                setHistory((prev) => ({ ...prev, dirty: false }));
                setSelectedVersionId(vid);
              }}
              onExportSvg={() => exportMutation.mutate()}
              onZoomIn={() => handleZoomStep(1.25)}
              onZoomOut={() => handleZoomStep(0.8)}
              onFitToScreen={() =>
                setViewBox(fitViewBoxForPlan(floorPlan.widthMeters, floorPlan.heightMeters))
              }
              onResetView={() =>
                setViewBox(fitViewBoxForPlan(floorPlan.widthMeters, floorPlan.heightMeters))
              }
              onToggleGrid={() => setGridEnabled((prev) => !prev)}
              onToggleSnap={() => setSnapEnabled((prev) => !prev)}
              onGridSizeChange={setGridSizeOverride}
              onUnitChange={setUnitOverride}
              isSaving={saveDraftMutation.isPending}
              isExporting={exportMutation.isPending}
              isCreatingDraft={createDraftMutation.isPending}
            />

            {/* Main 3-Pane Spatial Editor Workspace */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
              <div className="hidden lg:flex">
                <FloorPlanPalette
                  readOnly={readOnly}
                  activeTool={activeTool}
                  elements={history.present}
                  selectedIds={history.selectedIds}
                  onSelectTool={setActiveTool}
                  onOpenRoomPicker={() => setRoomPickerOpen(true)}
                  onOpenRowPicker={() => setRowPickerOpen(true)}
                  onQuickPlaceElement={handleQuickPlace}
                  onSelectElement={(id) => setHistory((prev) => ({ ...prev, selectedIds: [id] }))}
                  onToggleVisibility={(id) =>
                    setHistory((prev) =>
                      commitSnapshot(
                        prev,
                        prev.present.map((el) =>
                          el.id === id ? { ...el, isVisible: !el.isVisible } : el,
                        ),
                      ),
                    )
                  }
                  onToggleLock={(id) =>
                    setHistory((prev) =>
                      commitSnapshot(
                        prev,
                        prev.present.map((el) =>
                          el.id === id ? { ...el, isLocked: !el.isLocked } : el,
                        ),
                      ),
                    )
                  }
                />
              </div>

              <div className="flex min-h-[480px] flex-1 flex-col lg:min-h-[640px]">
                <FloorPlanCanvas
                  widthMeters={floorPlan.widthMeters}
                  heightMeters={floorPlan.heightMeters}
                  gridSizeMeters={gridSizeMeters}
                  unit={unit}
                  gridEnabled={gridEnabled}
                  snapEnabled={snapEnabled}
                  readOnly={readOnly}
                  activeTool={activeTool}
                  elements={history.present}
                  selectedIds={history.selectedIds}
                  validationIssues={[...liveValidation.errors, ...liveValidation.warnings]}
                  viewBox={viewBox}
                  zoomPercent={zoomPercent}
                  onViewBoxChange={setViewBox}
                  onZoomStep={handleZoomStep}
                  onSelectIds={(ids) => setHistory((prev) => ({ ...prev, selectedIds: ids }))}
                  onPreviewElements={(next) => setHistory((prev) => ({ ...prev, present: next }))}
                  onCommitElements={(next, nextSelected) =>
                    setHistory((prev) => commitSnapshot(prev, next, nextSelected))
                  }
                  onToolReset={() => setActiveTool('SELECT')}
                  onContextAction={handleContextAction}
                />
              </div>

              <FloorPlanPropertiesPanel
                floorPlan={floorPlan}
                facilityContext={facilityQuery.data}
                elements={history.present}
                selectedIds={history.selectedIds}
                unit={unit}
                readOnly={readOnly}
                validation={liveValidation}
                onUpdateElement={(elementId, updater) =>
                  setHistory((prev) =>
                    commitSnapshot(
                      prev,
                      prev.present.map((el) => (el.id === elementId ? updater(el) : el)),
                    ),
                  )
                }
                onAlignSelected={handleAlignSelected}
                onDuplicateSelected={handleDuplicateSelected}
                onDeleteSelected={handleDeleteSelected}
                onBatchLock={(locked) => {
                  const sel = new Set(history.selectedIds);
                  setHistory((prev) =>
                    commitSnapshot(
                      prev,
                      prev.present.map((el) => (sel.has(el.id) ? { ...el, isLocked: locked } : el)),
                    ),
                  );
                }}
                onBatchVisibility={(visible) => {
                  const sel = new Set(history.selectedIds);
                  setHistory((prev) =>
                    commitSnapshot(
                      prev,
                      prev.present.map((el) =>
                        sel.has(el.id) ? { ...el, isVisible: visible } : el,
                      ),
                    ),
                  );
                }}
                onSelectElement={(id) => setHistory((prev) => ({ ...prev, selectedIds: [id] }))}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/sites/${floorPlan.siteId}/buildings/${floorPlan.buildingId}/floors/${floorPlan.floorId}`}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Floor Detail</span>
                </Link>
              </Button>
              <p className="text-xs text-muted-foreground">
                Canonical coordinate origin: top-left (0, 0) in meters · Background image upload
                requires S3 object storage configuration (future phase).
              </p>
            </div>
          </div>
        )}

        <RoomPickerDialog
          open={roomPickerOpen}
          onOpenChange={setRoomPickerOpen}
          facilityContext={facilityQuery.data}
          placedRoomIds={placedRoomIds}
          onPickRoom={handlePlaceRoom}
        />

        <RowPickerDialog
          open={rowPickerOpen}
          onOpenChange={setRowPickerOpen}
          facilityContext={facilityQuery.data}
          placedRowIds={placedRowIds}
          onPickRow={handlePlaceRow}
        />

        {activeVersion ? (
          <>
            <VersionHistoryDialog
              open={historyOpen}
              onOpenChange={setHistoryOpen}
              versions={planQuery.data?.versions ?? [activeVersion]}
              activeVersionId={activeVersion.id}
              canEdit={canEdit}
              isRestoring={restoreDraftMutation.isPending}
              onSelectVersion={(vid) => {
                loadedVersionKeyRef.current = null;
                setHistory((prev) => ({ ...prev, dirty: false }));
                setSelectedVersionId(vid);
              }}
              onRestoreAsDraft={(vid) => restoreDraftMutation.mutate(vid)}
            />

            <PublishFloorPlanDialog
              open={publishOpen}
              onOpenChange={setPublishOpen}
              version={activeVersion}
              validation={liveValidation}
              dirty={history.dirty}
              isPublishing={publishMutation.isPending}
              errorMessage={
                publishMutation.error instanceof ApiClientError
                  ? publishMutation.error.message
                  : publishMutation.error
                    ? 'Failed to publish floor plan.'
                    : null
              }
              onConfirmPublish={(desc) => publishMutation.mutate(desc)}
            />
          </>
        ) : null}

        {floorPlan ? (
          <FloorPlanSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            floorPlan={floorPlan}
            isSaving={updateSettingsMutation.isPending}
            errorMessage={
              updateSettingsMutation.error instanceof ApiClientError
                ? updateSettingsMutation.error.message
                : updateSettingsMutation.error
                  ? 'Failed to update floor plan settings.'
                  : null
            }
            onSubmit={(payload) => updateSettingsMutation.mutate(payload)}
          />
        ) : null}

        <Dialog open={validationOpen} onOpenChange={setValidationOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Spatial Validation Report</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              {liveValidation.errors.length === 0 && liveValidation.warnings.length === 0 ? (
                <NotificationBanner
                  tone="success"
                  title="Layout passed all spatial validation rules"
                  description="All boundaries, overlaps, minimum dimensions, and facility links are valid."
                />
              ) : (
                <>
                  {liveValidation.errors.map((err, i) => (
                    <div
                      key={`verr-${i}`}
                      className="rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-red-800 dark:text-red-200"
                    >
                      <p className="font-mono text-[10px] font-semibold">{err.code}</p>
                      <p>{err.message}</p>
                    </div>
                  ))}
                  {liveValidation.warnings.map((warn, i) => (
                    <div
                      key={`vwarn-${i}`}
                      className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 dark:text-amber-200"
                    >
                      <p className="font-mono text-[10px] font-semibold">{warn.code}</p>
                      <p>{warn.message}</p>
                    </div>
                  ))}
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </FacilityTenantGate>
    </AppShell>
  );
}
