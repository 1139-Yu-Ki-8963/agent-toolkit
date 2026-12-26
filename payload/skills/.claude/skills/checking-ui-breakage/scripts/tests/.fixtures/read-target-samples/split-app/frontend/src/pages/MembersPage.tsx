import { useEffect, useState } from 'react'
import { api, type Member } from '../api/client'

export default function MembersPage() {
  const [rows, setRows] = useState<Member[]>([])
  useEffect(() => {
    api.members
      .list()
      .then(setRows)
  }, [])
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id}>{row.name}</li>
      ))}
    </ul>
  )
}
