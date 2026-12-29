import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { queryKeys } from "@/api/query-keys"
import { ThemeContext } from "@/hooks/use-theme"
import { DownloadSpeedChart } from "./DownloadSpeedChart"

async function renderCard(running: number, speed: number, previous: number, failed = false) {
  const client = new QueryClient()
  client.setQueryData(queryKeys.downloads, [])
  client.setQueryData(queryKeys.downloadStats, {
    total_speed: speed,
    running_tasks: running,
  })
  client.setQueryData(queryKeys.downloadSpeedHistory(300, 1), {
    to: 301,
    bucket: 1,
    average_speed: 1024,
    peak_speed: 2048,
    points: [
      { at: 53, running_tasks: 1, total_speed: previous },
      { at: 300, running_tasks: 0, total_speed: 0 },
    ],
  })
  if (failed) {
    await client.fetchQuery({
      queryKey: queryKeys.downloadStats,
      queryFn: async () => { throw new Error("offline") },
      retry: false,
    }).catch(() => undefined)
  }
  const markup = renderToStaticMarkup(
    <ThemeContext.Provider value={{ theme: "light", resolvedTheme: "light", setTheme: () => {} }}>
      <QueryClientProvider client={client}>
        <DownloadSpeedChart />
      </QueryClientProvider>
    </ThemeContext.Provider>
  )
  client.clear()
  return markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
}

describe("实时下载速度", () => {
  it("历史有流量时仍能显示空闲并保留曲线", async () => {
    const text = await renderCard(0, 0, 2048)
    expect(text).toContain("空闲")
    expect(text).not.toContain("当前没有下载活动")
    expect(text).toContain("3 秒滑动均速")
  })
  it("运行中零速显示等待数据", async () => {
    const text = await renderCard(1, 0, 0)
    expect(text).toContain("等待数据")
    expect(text).not.toContain("当前没有下载活动")
  })
  it("当前速度独立于曲线的最后一个点", async () => {
    const text = await renderCard(1, 4194304, 0)
    expect(text).toContain("下载中")
    expect(text).toMatch(/当前速度 4(?:\.0)? MB\/s/)
  })
  it("请求失败后不显示缓存的实时数据", async () => {
    const text = await renderCard(1, 4194304, 0, true)
    expect(text).toContain("离线")
    expect(text).toContain("当前速度 —")
    expect(text).not.toContain("下载中")
  })
})
