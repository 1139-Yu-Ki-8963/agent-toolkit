const BASE = '/api'

async function req<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`)
  return res.json()
}

export type Member = { id: number; name: string }

export const api = {
  members: {
    list: () => req<Member[]>('/members'),
  },
  teams: {
    members: (teamId: number) => req<Member[]>(`/teams/${teamId}/members`),
    list: () => req<unknown[]>('/teams'),
  },
}
