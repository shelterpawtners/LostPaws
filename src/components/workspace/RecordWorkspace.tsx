import { useEffect, useRef, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

/** The open record, kept in the address so Back and reload work. */
export function useRecordParam() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const recordId = params.get("record");
  function setRecordId(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) {
      next.set("record", id);
      setParams(next, { state: { fromList: true } });
    } else if ((location.state as { fromList?: boolean } | null)?.fromList) {
      navigate(-1);
    } else {
      next.delete("record");
      setParams(next, { replace: true });
    }
  }
  return [recordId, setRecordId] as const;
}

/**
 * Shows the list, or the record in its place. The list stays mounted, so its
 * view, search and sort survive, and focus returns to the record's row.
 */
export function RecordWorkspace({
  recordId,
  record,
  children,
}: {
  recordId: string | null;
  /** The record page, or nothing while the id is unknown. */
  record: ReactNode;
  children: ReactNode;
}) {
  const open = !!recordId && !!record;
  const list = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (open) {
      last.current = recordId;
      return;
    }
    const id = last.current;
    if (!id) return;
    last.current = null;
    const row = list.current?.querySelector(`[data-row="${CSS.escape(id)}"]`);
    (
      row?.querySelector<HTMLElement>(".recordGrid__name") ??
      list.current?.querySelector<HTMLElement>('input[type="search"]')
    )?.focus();
  }, [open, recordId]);
  return (
    <>
      {open && record}
      <div ref={list} className="recordWorkspace" hidden={open}>
        {children}
      </div>
    </>
  );
}
