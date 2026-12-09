import React, { useEffect, useState } from 'react';
export default function Members() {
  const [rows, setRows] = useState([]);
  useEffect(() => { fetch('http://localhost:8000/api/members?limit=5').then((r) => r.json()).then(setRows); }, []);
  return rows.map((r) => <li key={r.id}>{r.name}</li>);
}
