import { useEffect, useState } from 'react';
import { Alert, Collapse, LinearProgress } from '@mui/material';
import { isWaking } from '../api/client';

/**
 * Shown while a request is slow or being retried: on Render's free plan the
 * backend sleeps after 15 idle minutes and takes up to a minute to wake.
 */
export function WakingBanner() {
  const [waking, setWaking] = useState(isWaking);

  useEffect(() => {
    const onChange = (e: Event) => setWaking((e as CustomEvent<boolean>).detail);
    window.addEventListener('gd:waking', onChange);
    return () => window.removeEventListener('gd:waking', onChange);
  }, []);

  return (
    <Collapse in={waking} unmountOnExit>
      <Alert severity="info" sx={{ mb: 2 }}>
        Waking up the server… It sleeps after 15 minutes without use, so the first load can take up to a minute. It will carry on by itself.
        <LinearProgress sx={{ mt: 1 }} />
      </Alert>
    </Collapse>
  );
}
