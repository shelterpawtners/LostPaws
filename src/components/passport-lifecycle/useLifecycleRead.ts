import { useCallback, useEffect, useState } from "react";

export function useLifecycleRead<T>(read: () => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    setLoading(true);
    setFailed(false);
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      setFailed(false);
      try {
        const result = await read();
        if (current) setData(result);
      } catch {
        if (current) setFailed(true);
      } finally {
        if (current) setLoading(false);
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [read, revision]);

  return { data, loading, failed, reload };
}
