export function parseYouTubeUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Expected a valid YouTube URL.");
  }

  const host = url.hostname.replace(/^www\./, "");
  let videoId = "";

  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] ?? "";
  } else if (host === "youtube.com" || host === "m.youtube.com") {
    if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v") ?? "";
    } else {
      const parts = url.pathname.split("/").filter(Boolean);
      if (["shorts", "live", "embed"].includes(parts[0])) {
        videoId = parts[1] ?? "";
      }
    }
  }

  if (!videoId) {
    throw new Error("Could not extract a YouTube video ID from the URL.");
  }

  return {
    input,
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
    videoId,
  };
}

export function formatDateStamp(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function buildRunId(videoId, date = new Date()) {
  return `${formatDateStamp(date)}-${videoId}`;
}
