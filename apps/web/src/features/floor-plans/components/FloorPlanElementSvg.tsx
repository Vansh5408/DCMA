'use client';

import { getLineEndpointsFromBox } from '@dcam/contracts';
import * as React from 'react';
import type { DraftElement } from '../floor-plan-editor.state';

interface FloorPlanElementSvgProps {
  readonly element: DraftElement;
  readonly isSelected: boolean;
  readonly isHovered: boolean;
  readonly hasError: boolean;
  readonly hasWarning: boolean;
  readonly onPointerDown: (event: React.PointerEvent<SVGGElement>, element: DraftElement) => void;
  readonly onMouseEnter: (elementId: string) => void;
  readonly onMouseLeave: (elementId: string) => void;
  readonly onContextMenu: (event: React.MouseEvent<SVGGElement>, element: DraftElement) => void;
}

export const FloorPlanElementSvg = React.memo(function FloorPlanElementSvg({
  element,
  isSelected,
  isHovered,
  hasError,
  hasWarning,
  onPointerDown,
  onMouseEnter,
  onMouseLeave,
  onContextMenu,
}: FloorPlanElementSvgProps) {
  if (!element.isVisible) {
    return null;
  }

  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const transform =
    Math.abs(element.rotation) > 1e-4 && element.shapeType !== 'LINE'
      ? `rotate(${element.rotation} ${cx} ${cy})`
      : undefined;

  const customColor = element.metadataJson?.color;
  const opacity = element.metadataJson?.fillOpacity ?? 0.24;

  const strokeHighlight = hasError
    ? '#dc2626'
    : isSelected
      ? '#0284c7'
      : hasWarning
        ? '#d97706'
        : isHovered
          ? '#38bdf8'
          : undefined;

  const labelText = element.linkedRoomCode
    ? `${element.linkedRoomCode} · ${element.name}`
    : element.linkedRowCode
      ? `${element.linkedRowCode} · ${element.name}`
      : element.name;

  const renderBody = () => {
    if (element.elementType === 'WALL') {
      if (element.shapeType === 'LINE') {
        const line = getLineEndpointsFromBox(element);
        return (
          <g>
            <line
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="transparent"
              strokeWidth={Math.max(0.45, line.thickness + 0.25)}
              strokeLinecap="round"
            />
            <line
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke={strokeHighlight ?? customColor ?? '#0f172a'}
              strokeWidth={line.thickness}
              strokeLinecap="square"
            />
          </g>
        );
      }
      return (
        <rect
          x={element.x}
          y={element.y}
          width={element.width}
          height={element.height}
          fill={customColor ?? '#0f172a'}
          stroke={strokeHighlight ?? '#0f172a'}
          strokeWidth={isSelected || hasError ? 0.08 : 0.02}
        />
      );
    }

    if (element.elementType === 'DOOR') {
      const swing = element.metadataJson?.swingDirection ?? 'LEFT_IN';
      const leafLen = Math.max(0.4, Math.min(element.width, 2.4));
      const arcRadius = Math.max(0.4, leafLen * 0.85);
      const flipX = swing.startsWith('RIGHT');
      const flipY = swing.endsWith('OUT');
      const hingeX = flipX ? element.x + element.width : element.x;
      const tipX = flipX ? hingeX - leafLen : hingeX + leafLen;
      const midY = element.y + element.height / 2;
      const openY = flipY ? midY - arcRadius : midY + arcRadius;

      return (
        <g>
          <rect
            x={element.x}
            y={element.y}
            width={element.width}
            height={element.height}
            fill="#fef3c7"
            fillOpacity={0.5}
            stroke={strokeHighlight ?? '#b45309'}
            strokeWidth={isSelected ? 0.07 : 0.04}
          />
          <line x1={hingeX} y1={midY} x2={hingeX} y2={openY} stroke="#92400e" strokeWidth={0.06} />
          {swing === 'SLIDING' ? (
            <line
              x1={element.x + element.width * 0.15}
              y1={midY}
              x2={element.x + element.width * 0.85}
              y2={midY}
              stroke="#92400e"
              strokeWidth={0.07}
            />
          ) : (
            <path
              d={`M ${hingeX} ${openY} A ${arcRadius} ${arcRadius} 0 0 ${flipX === flipY ? 1 : 0} ${tipX} ${midY}`}
              fill="none"
              stroke="#b45309"
              strokeWidth={0.035}
              strokeDasharray="0.12 0.08"
            />
          )}
        </g>
      );
    }

    if (element.elementType === 'WINDOW') {
      return (
        <g>
          <rect
            x={element.x}
            y={element.y}
            width={element.width}
            height={element.height}
            fill="#e0f2fe"
            fillOpacity={0.75}
            stroke={strokeHighlight ?? '#0284c7'}
            strokeWidth={isSelected ? 0.07 : 0.04}
          />
          <line
            x1={element.x}
            y1={element.y + element.height * 0.35}
            x2={element.x + element.width}
            y2={element.y + element.height * 0.35}
            stroke="#0369a1"
            strokeWidth={0.03}
          />
          <line
            x1={element.x}
            y1={element.y + element.height * 0.65}
            x2={element.x + element.width}
            y2={element.y + element.height * 0.65}
            stroke="#0369a1"
            strokeWidth={0.03}
          />
        </g>
      );
    }

    if (element.elementType === 'COLUMN') {
      if (element.metadataJson?.columnShape === 'CIRCLE') {
        return (
          <ellipse
            cx={cx}
            cy={cy}
            rx={element.width / 2}
            ry={element.height / 2}
            fill={customColor ?? '#475569'}
            stroke={strokeHighlight ?? '#0f172a'}
            strokeWidth={isSelected ? 0.08 : 0.04}
          />
        );
      }
      return (
        <g>
          <rect
            x={element.x}
            y={element.y}
            width={element.width}
            height={element.height}
            fill={customColor ?? '#475569'}
            stroke={strokeHighlight ?? '#0f172a'}
            strokeWidth={isSelected ? 0.08 : 0.04}
          />
          <line
            x1={element.x}
            y1={element.y}
            x2={element.x + element.width}
            y2={element.y + element.height}
            stroke="#cbd5e1"
            strokeOpacity={0.6}
            strokeWidth={0.03}
          />
        </g>
      );
    }

    if (element.elementType === 'ANNOTATION') {
      const fontSize = element.metadataJson?.fontSize ?? 0.55;
      const boxW = Math.max(1.2, element.width);
      const boxH = Math.max(0.5, element.height);
      const bx = element.shapeType === 'POINT' ? element.x - boxW / 2 : element.x;
      const by = element.shapeType === 'POINT' ? element.y - boxH / 2 : element.y;
      const tx = element.shapeType === 'POINT' ? element.x : cx;
      const ty = element.shapeType === 'POINT' ? element.y : cy;

      return (
        <g>
          <rect
            x={bx}
            y={by}
            width={boxW}
            height={boxH}
            rx={0.08}
            fill="#ffffff"
            fillOpacity={isSelected || isHovered ? 0.75 : 0.01}
            stroke={strokeHighlight ?? (isSelected ? '#0284c7' : 'transparent')}
            strokeWidth={0.04}
            strokeDasharray="0.14 0.1"
          />
          <text
            x={tx}
            y={ty}
            fontSize={fontSize}
            fontWeight={600}
            fill={customColor ?? '#0f172a'}
            textAnchor="middle"
            dominantBaseline="central"
            className="select-none"
          >
            {element.name}
          </text>
        </g>
      );
    }

    const paletteByType: Record<
      'ROOM' | 'ROW_OUTLINE' | 'AISLE' | 'RESTRICTED_ZONE' | 'UTILITY_ZONE',
      { stroke: string; fill: string; dash?: string }
    > = {
      ROOM: { stroke: '#0284c7', fill: '#bae6fd' },
      ROW_OUTLINE: { stroke: '#0f4c81', fill: '#94a3b8' },
      AISLE: {
        stroke:
          element.metadataJson?.aisleType === 'HOT'
            ? '#ea580c'
            : element.metadataJson?.aisleType === 'MAINTENANCE'
              ? '#64748b'
              : '#0891b2',
        fill:
          element.metadataJson?.aisleType === 'HOT'
            ? '#fed7aa'
            : element.metadataJson?.aisleType === 'MAINTENANCE'
              ? '#e2e8f0'
              : '#cffafe',
        dash: '0.24 0.12',
      },
      RESTRICTED_ZONE: {
        stroke: '#dc2626',
        fill: 'url(#dcam-restricted-hatch)',
        dash: '0.2 0.1',
      },
      UTILITY_ZONE: {
        stroke: '#d97706',
        fill: '#fef3c7',
        dash: '0.18 0.1',
      },
    };

    const style = paletteByType[element.elementType];
    const strokeColor = strokeHighlight ?? customColor ?? style.stroke;
    const fill =
      customColor && element.elementType !== 'RESTRICTED_ZONE' ? customColor : style.fill;
    const labelFontSize = Math.max(0.28, Math.min(0.68, element.height * 0.18));

    const bayDividers =
      element.elementType === 'ROW_OUTLINE' && element.width >= 1.2
        ? Array.from(
            { length: Math.min(20, Math.max(1, Math.floor(element.width / 0.8) - 1)) },
            (_, idx) => {
              const step = element.width / Math.max(2, Math.floor(element.width / 0.8));
              const lx = element.x + (idx + 1) * step;
              return (
                <line
                  key={`bay-${idx}`}
                  x1={lx}
                  y1={element.y + 0.08}
                  x2={lx}
                  y2={element.y + element.height - 0.08}
                  stroke={strokeColor}
                  strokeOpacity={0.35}
                  strokeWidth={0.03}
                />
              );
            },
          )
        : null;

    if (element.shapeType === 'POLYGON' && element.geometryJson?.kind === 'POLYGON') {
      const pointsAttr = element.geometryJson.points.map((p) => `${p.x},${p.y}`).join(' ');
      return (
        <g>
          <polygon
            points={pointsAttr}
            fill={fill}
            fillOpacity={element.elementType === 'RESTRICTED_ZONE' ? 0.9 : opacity}
            stroke={strokeColor}
            strokeWidth={isSelected || hasError ? 0.09 : 0.06}
            strokeDasharray={style.dash}
          />
          <text
            x={cx}
            y={cy}
            fontSize={labelFontSize}
            fontWeight={600}
            fill="#0f172a"
            textAnchor="middle"
            dominantBaseline="central"
            className="select-none"
          >
            {labelText}
          </text>
        </g>
      );
    }

    return (
      <g>
        <rect
          x={element.x}
          y={element.y}
          width={element.width}
          height={element.height}
          rx={element.elementType === 'ROW_OUTLINE' ? 0.08 : 0}
          fill={fill}
          fillOpacity={element.elementType === 'RESTRICTED_ZONE' ? 0.9 : opacity}
          stroke={strokeColor}
          strokeWidth={isSelected || hasError ? 0.09 : 0.06}
          strokeDasharray={style.dash}
        />
        {bayDividers}
        <text
          x={cx}
          y={cy}
          fontSize={labelFontSize}
          fontWeight={600}
          fill="#0f172a"
          textAnchor="middle"
          dominantBaseline="central"
          className="select-none"
        >
          {labelText}
        </text>
      </g>
    );
  };

  return (
    <g
      data-testid={`fp-element-${element.id}`}
      data-element-id={element.id}
      data-element-type={element.elementType}
      transform={transform}
      onPointerDown={(e) => onPointerDown(e, element)}
      onMouseEnter={() => onMouseEnter(element.id)}
      onMouseLeave={() => onMouseLeave(element.id)}
      onContextMenu={(e) => onContextMenu(e, element)}
      style={{ cursor: element.isLocked ? 'not-allowed' : 'move' }}
    >
      {renderBody()}
    </g>
  );
});
