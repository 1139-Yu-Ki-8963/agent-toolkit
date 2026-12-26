import React from 'react';
import type { Member } from '../lib/types';
import { members } from '../data/members';
import { helper } from '../lib/helper';
import { libInfo } from '../lib';
import './style.css';
export default function MemberList() {
  return members.map((m) => <li key={m.id}>{helper(m.name)}</li>);
}
