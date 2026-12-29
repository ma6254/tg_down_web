import { useEffect, useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/api/endpoints"
import { queryKeys } from "@/api/query-keys"
import { useDownloads } from "@/hooks/use-downloads"
import { hasActiveDownloads } from "@/lib/download"
import {
  normalizeWindowSeconds,
  speedHistoryBucketSeconds,
  speedHistoryPollIntervalMs,
} from "@/lib/speed-chart"

/** 默认窗口：最近 5 分钟。 */
export const SPEED_HISTORY_WINDOW_SECONDS = 300

const ACTIVE_INTERVAL_MS = 1_000
const IDLE_INTERVAL_MS = 10_000

interface SpeedHistoryOptions {
  windowSeconds?: number
  /** 聚合粒度；省略时按窗口自动取，保证点数不超过服务端上限。 */
  bucketSeconds?: number
}

/** 当前速度与历史曲线分开查询。开始、结束时立即同步，空闲时降频。 */
export function useDownloadSpeedHistory({
  windowSeconds = SPEED_HISTORY_WINDOW_SECONDS,
  bucketSeconds,
}: SpeedHistoryOptions = {}) {
  const window = normalizeWindowSeconds(windowSeconds)
  const bucket = Math.max(
    1,
    Math.round(bucketSeconds ?? speedHistoryBucketSeconds(window))
  )

  // 只读共享缓存，不额外轮询任务列表；Sidebar 在有活动任务时已经每 2s 刷新。
  const downloads = useDownloads({ poll: false })
  const downloadsActive = hasActiveDownloads(downloads.data ?? [])

  const stats = useQuery({
    queryKey: queryKeys.downloadStats,
    queryFn: ({ signal }) => api.downloads.stats(signal),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      speedHistoryPollIntervalMs(downloadsActive, query.state.data),
  })

  const history = useQuery({
    queryKey: queryKeys.downloadSpeedHistory(window, bucket),
    queryFn: ({ signal }) => api.downloads.speedHistory({ window, bucket }, signal),
    staleTime: 0,
    refetchInterval: (query) => {
      const last = query.state.data?.points.at(-1)
      return speedHistoryPollIntervalMs(
        downloadsActive || (stats.data?.running_tasks ?? 0) > 0,
        last,
        ACTIVE_INTERVAL_MS,
        IDLE_INTERVAL_MS
      )
    },
  })

  const { refetch: refreshStats } = stats
  const { refetch: refreshHistory } = history
  const previousActive = useRef(downloadsActive)
  useEffect(() => {
    if (previousActive.current === downloadsActive) return
    previousActive.current = downloadsActive
    void refreshStats()
    void refreshHistory()
  }, [downloadsActive, refreshStats, refreshHistory])

  return { stats, history }
}
