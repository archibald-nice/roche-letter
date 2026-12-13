// Process-local only: subscriptions live in the browser, not a shared disk file.
export function createFeedPool(fetchFeed, clock = Date.now) {
  const jobs = new Map();
  const runningKeys = new Set();
  let running = 0;
  function tick() {
    for (const [key, job] of jobs) {
      if (running >= 4) break;
      if (runningKeys.has(key) || clock() < job.due) continue;
      runningKeys.add(key);
      running++;
      void fetchFeed(job.config).then(result => {
        job.result = result;
        job.error = null;
      }, error => { job.error = error.message || 'Refresh failed'; }).finally(() => {
        job.attempt = clock();
        job.due = job.attempt + job.config.refreshMinutes * 60000;
        runningKeys.delete(key);
        running--;
      });
    }
  }
  function sync({ profile, configs }) {
    if (!/^[a-f0-9-]{36}$/.test(profile) || !Array.isArray(configs) || configs.length > 50) throw Error('Invalid schedule');
    const wanted = new Map();
    for (const config of configs) {
      if (!config || typeof config.id !== 'string' || !config.id || config.id.length > 48 || ![15, 60, 120, 360, 1440].includes(config.refreshMinutes)) throw Error('Invalid task');
      const url = new URL(config.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Error('Invalid feed');
      wanted.set(`${profile}:${config.id}`, config);
    }
    const previous = [...jobs.keys()].filter(key => key.startsWith(`${profile}:`));
    if (jobs.size - previous.length + wanted.size > 100) throw Error('Schedule full');
    for (const key of previous) if (!wanted.has(key)) jobs.delete(key);
    const changes = [];
    for (const [key, config] of wanted) {
      const { lastAttemptedAt, lastError, ...fields } = config;
      const signature = JSON.stringify(fields);
      const cursor = Math.min(clock(), Date.parse(lastAttemptedAt ?? config.addedAt) || 0);
      let job = jobs.get(key);
      if (!job || job.signature !== signature || cursor > job.attempt) {
        job = { signature, config: fields, attempt: cursor, due: cursor + config.refreshMinutes * 60000 };
        jobs.set(key, job);
      }
      if (job.attempt > cursor) changes.push({ id: config.id, attemptedAt: new Date(job.attempt).toISOString(), error: job.error, result: job.result });
    }
    tick();
    return changes;
  }
  return { sync, tick };
}
