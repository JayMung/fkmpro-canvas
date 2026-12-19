import { BaseEdge, EdgeLabelRenderer, getBezierPath } from '@xyflow/react';
import { X } from 'lucide-react';
import { useEditor } from './context.js';
import { cx } from '../util.js';
import { roleLabel } from '../shared/multimodal.js';

// Bezier edge; animated "flow" when it touches the selected node, delete button when selected, role of the
// reference (Identité, Caméra, Voix…) written on the link when one was chosen.
export default function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, data }) {
  const ed = useEditor();
  const [path, lx, ly] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.35 });
  const active = selected || data?.active;
  return (
    <>
      <BaseEdge id={id} path={path} className={cx('fe-base', active && 'active')} interactionWidth={18} />
      {active && <path d={path} className="fe-flow" fill="none" />}
      {data?.role && data.role !== 'auto' && !selected && (
        <EdgeLabelRenderer>
          <span className={cx('edge-role nodrag nopan', active && 'active')} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>{roleLabel(data.kind, data.role)}</span>
        </EdgeLabelRenderer>
      )}
      {selected && (
        <EdgeLabelRenderer>
          <button type="button" className="edge-x nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }} onClick={() => ed.removeEdge(id)} aria-label="Supprimer le lien"><X size={12} /></button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
