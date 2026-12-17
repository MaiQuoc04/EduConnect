import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { errorText } from '../../messages.js';
import { LIVE, useLiveVersion } from '../../hooks/useLiveVersion.js';

// Loads GET /account/profile (UC-04) for SCR-03 and SCR-33.
export function useProfile() {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  // An admin or the School Manager may change the profile meanwhile (name, class, contact).
  const live = useLiveVersion([...LIVE.STUDENTS, 'teachers', 'classes']);
  useEffect(() => {
    let alive = true;
    api
      .get('/account/profile')
      .then(({ data }) => alive && setState({ loading: false, data, error: '' }))
      .catch((err) => alive && setState({ loading: false, data: null, error: errorText(err) }));
    return () => {
      alive = false;
    };
  }, [live]);
  return state;
}
