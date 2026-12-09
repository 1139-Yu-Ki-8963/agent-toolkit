import React from 'react';
import { ROWS } from './rows';
export default function App() { return ROWS.map((r) => <i key={r}>{r}</i>); }
