import { http } from '../../lib/http'
import { GitHubUser, GitHubRepo, GitHubCommit } from '../../types'

const getHeaders = (token: string) => ({
  Accept: 'application/vnd.github.v3+json',
  Authorization: `Bearer ${token.trim()}`,
})

export const githubApi = {
  getProfile: async (token: string): Promise<GitHubUser> => {
    const res = await http.get('https://api.github.com/user', getHeaders(token))
    if (!res.ok) {
      throw new Error(`Xác thực thất bại (${res.status}): Kiểm tra lại Personal Access Token.`)
    }
    return res.json()
  },

  getRepos: async (token: string): Promise<GitHubRepo[]> => {
    let allRepos: GitHubRepo[] = []
    let page = 1
    const perPage = 100

    while (page <= 5) {
      const url = `https://api.github.com/user/repos?per_page=${perPage}&page=${page}&affiliation=owner,collaborator,organization_member&sort=updated`
      const res = await http.get(url, getHeaders(token))
      if (!res.ok) break

      const data: GitHubRepo[] = await res.json()
      if (!Array.isArray(data) || data.length === 0) break

      allRepos = [...allRepos, ...data]
      if (data.length < perPage) break
      page++
    }

    return allRepos
  },

  getRepoStats: async (token: string, owner: string, repo: string) => {
    try {
      const [branchesRes, commitsRes] = await Promise.all([
        http.get(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=1`, getHeaders(token)),
        http.get(`https://api.github.com/repos/${owner}/${repo}/commits?per_page=1`, getHeaders(token)),
      ])

      const parseLinkHeader = (linkHeader: string | null) => {
        if (!linkHeader) return 1
        const match = linkHeader.match(/page=(\d+)>; rel="last"/)
        return match ? parseInt(match[1], 10) : 1
      }

      const branchesCount = parseLinkHeader(branchesRes.headers.get('link'))
      const commitsCount = parseLinkHeader(commitsRes.headers.get('link'))

      return {
        branches: branchesCount,
        commits: commitsCount,
      }
    } catch {
      return { branches: 1, commits: 1 }
    }
  },

  renameRepo: async (token: string, owner: string, oldName: string, newName: string) => {
    const res = await http.patch(
      `https://api.github.com/repos/${owner}/${oldName}`,
      { name: newName },
      getHeaders(token)
    )
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.message || `Lỗi đổi tên repository (${res.status})`)
    }
    return res.json()
  },

  deleteRepo: async (token: string, owner: string, repoName: string) => {
    const res = await http.delete(
      `https://api.github.com/repos/${owner}/${repoName}`,
      undefined,
      getHeaders(token)
    )
    if (!res.ok && res.status !== 204) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.message || `Lỗi xóa repository (${res.status})`)
    }
    return true
  },

  getRepoCommits: async (token: string, owner: string, repo: string, perPage = 30): Promise<GitHubCommit[]> => {
    const res = await http.get(
      `https://api.github.com/repos/${owner}/${repo}/commits?per_page=${perPage}`,
      getHeaders(token)
    )
    if (!res.ok) {
      if (res.status === 409) return [] // Empty repository
      const err = await res.json().catch(() => ({}))
      throw new Error(err.message || `Không thể tải commits (${res.status})`)
    }
    const data: GitHubCommit[] = await res.json()
    return (Array.isArray(data) ? data : []).map((c) => ({
      ...c,
      repository: {
        name: repo,
        full_name: `${owner}/${repo}`,
      },
    }))
  },

  getGlobalCommits: async (token: string, repos?: GitHubRepo[]): Promise<GitHubCommit[]> => {
    const repoList = repos && repos.length > 0 ? repos : await githubApi.getRepos(token)
    if (repoList.length === 0) return []

    const topRepos = [...repoList]
      .sort(
        (a, b) =>
          new Date(b.pushed_at || b.updated_at).getTime() -
          new Date(a.pushed_at || a.updated_at).getTime()
      )
      .slice(0, 10)

    const results = await Promise.all(
      topRepos.map((repo) =>
        githubApi
          .getRepoCommits(token, repo.owner.login, repo.name, 10)
          .catch(() => [] as GitHubCommit[])
      )
    )

    return results
      .flat()
      .sort(
        (a, b) =>
          new Date(b.commit.author.date).getTime() - new Date(a.commit.author.date).getTime()
      )
      .slice(0, 50)
  },

  getTrending: async (
    timeframe: 'daily' | 'weekly' | 'monthly',
    query = '',
    token?: string | null
  ): Promise<GitHubRepo[]> => {
    const now = new Date()
    const days = timeframe === 'daily' ? 1 : timeframe === 'weekly' ? 7 : 30
    now.setDate(now.getDate() - days)
    const dateStr = now.toISOString().split('T')[0]

    const trimmedQuery = query.trim()
    const q = trimmedQuery ? `${trimmedQuery} created:>${dateStr}` : `stars:>10 created:>${dateStr}`
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=30`

    const headers = token
      ? getHeaders(token)
      : { Accept: 'application/vnd.github.v3+json' }

    const res = await http.get(url, headers)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.message || `Không thể tải GitHub Trending (${res.status})`)
    }
    const data = await res.json()
    return data.items || []
  },
}
