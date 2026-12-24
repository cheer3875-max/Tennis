/**
 * CourtLog IndexedDB 轻量封装（零外部依赖，100% 离线可用）
 * Stores:
 *  - logs: 训练日志（支持后续扩展图片 Blob 附件）
 *  - rackets: 球拍与线床信息
 *  - supplies: 消耗品库存
 *  - meta: 赛前清单状态、主题、提醒折叠状态、计时器持久化状态等键值配置
 */

const DB_NAME = 'CourtLogDB';
const DB_VERSION = 1;

const CourtDB = (() => {
  let dbInstance = null;

  function open() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('logs')) {
          const logStore = db.createObjectStore('logs', { keyPath: 'id' });
          logStore.createIndex('date', 'date', { unique: false });
          logStore.createIndex('racketId', 'racketId', { unique: false });
        }
        if (!db.objectStoreNames.contains('rackets')) {
          db.createObjectStore('rackets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('supplies')) {
          db.createObjectStore('supplies', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        dbInstance = event.target.result;
        resolve(dbInstance);
      };

      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  async function getAll(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function put(storeName, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function remove(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function clear(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function getMeta(key, fallback = null) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
      req.onerror = () => reject(req.error);
    });
  }

  async function setMeta(key, value) {
    return put('meta', { key, value });
  }

  async function bulkReplace(storeName, items) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function todayOffset(daysDelta = 0) {
    const d = new Date();
    d.setDate(d.getDate() + daysDelta);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getDefaultSeed() {
    const rackets = [
      {
        id: 'rk-phantom-97p',
        name: 'Prince Phantom 97P',
        weight: 320,
        stringModel: 'Luxilon 4G',
        tension: '46/44 lbs',
        stringDate: todayOffset(-28),
        stringSessionId: 'ss-97p-1',
        baseHours: 12,
        thresholdHours: 18,
        note: '主力控球拍，平击指向性极佳'
      },
      {
        id: 'rk-phantom-100x',
        name: 'Prince Phantom 100X',
        weight: 305,
        stringModel: 'Hyper-G Soft / HEAD Velocity MLT 1.25mm',
        tension: '48 lbs',
        stringDate: todayOffset(-14),
        stringSessionId: 'ss-100x-1',
        baseHours: 4,
        thresholdHours: 18,
        note: '容错率更高，双打/长时间对拉轻松'
      },
      {
        id: 'rk-head-speed-mp',
        name: '2014 Head Speed MP',
        weight: 315,
        stringModel: '常规聚酯/仿肠（可点编辑补充）',
        tension: '48 lbs',
        stringDate: todayOffset(-40),
        stringSessionId: 'ss-speed-1',
        baseHours: 6,
        thresholdHours: 18,
        note: '经典均衡手感，攻防转换顺手'
      },
      {
        id: 'rk-pure-drive',
        name: 'Babolat Pure Drive',
        weight: 300,
        stringModel: 'G-Spin / HEAD Velocity MLT',
        tension: '48 lbs',
        stringDate: todayOffset(-10),
        stringSessionId: 'ss-pd-1',
        baseHours: 2,
        thresholdHours: 18,
        note: '借力与出球速度好，注意压制过网弧线'
      }
    ];

    const supplies = [
      { id: 'sp-grip', name: '干性手胶', qty: 6, unit: '条', minQty: 3 },
      { id: 'sp-lens', name: '日抛硅水凝胶隐形 (Hydron Slim)', qty: 14, unit: '片', minQty: 6 },
      { id: 'sp-wristband', name: '棉质护腕 / 头带', qty: 3, unit: '组', minQty: 1 },
      { id: 'sp-electrolyte', name: '电解质补给 (WHO盐包/宝矿力/补水啦)', qty: 5, unit: '份', minQty: 2 }
    ];

    const logs = [
      {
        id: 'log-seed-1',
        date: todayOffset(-6),
        duration: 2,
        type: '底线对拉',
        location: '广宁县体育中心网球场',
        racketId: 'rk-phantom-97p',
        stringSessionId: 'ss-97p-1',
        clearanceScore: 3,
        netErrors: 14,
        depthScore: 4,
        sliceVolleyScore: 3,
        footworkScore: 3,
        notes: '前半小时平击偏多，反手和正手变线各下网几次。后半段刻意把过网高度拉到网带上方一个拍头，深度立刻稳了。'
      },
      {
        id: 'log-seed-2',
        date: todayOffset(-3),
        duration: 1,
        type: '单人对墙',
        location: '广宁县体育中心网球场',
        racketId: 'rk-phantom-100x',
        stringSessionId: 'ss-100x-1',
        clearanceScore: 4,
        netErrors: 6,
        depthScore: 4,
        sliceVolleyScore: 4,
        footworkScore: 4,
        notes: '配合 SwitchedOn 反应提示做分腿垫步与击球点前移练习，切削过渡节奏明显更顺。'
      },
      {
        id: 'log-seed-3',
        date: todayOffset(-1),
        duration: 2,
        type: '计分赛',
        location: '广宁县体育中心网球场',
        racketId: 'rk-phantom-97p',
        stringSessionId: 'ss-97p-1',
        clearanceScore: 4,
        netErrors: 8,
        depthScore: 4,
        sliceVolleyScore: 4,
        footworkScore: 4,
        notes: '带了 2L 自制 WHO 电解质水，体能保持不错。减少盲目压线后，非受迫性下网失误从 14 次降到 8 次。'
      }
    ];

    const defaultChecklist = {
      rackets: ['rk-phantom-97p', 'rk-phantom-100x'],
      items: {
        lens: false,
        grip: false,
        ankle: false,
        wristband: false,
        shoes: false,
        hydration: false,
        balls: false
      }
    };

    return { rackets, supplies, logs, defaultChecklist };
  }

  async function initIfEmpty() {
    const initialized = await getMeta('initialized', false);
    if (initialized) return false;
    await resetToDefault();
    return true;
  }

  async function resetToDefault() {
    const seed = getDefaultSeed();
    await bulkReplace('rackets', seed.rackets);
    await bulkReplace('supplies', seed.supplies);
    await bulkReplace('logs', seed.logs);
    await setMeta('checklist', seed.defaultChecklist);
    await setMeta('initialized', true);
  }

  async function exportAll() {
    const [logs, rackets, supplies, checklist, theme, reminderCollapsed] = await Promise.all([
      getAll('logs'),
      getAll('rackets'),
      getAll('supplies'),
      getMeta('checklist', null),
      getMeta('theme', 'dark'),
      getMeta('reminderCollapsed', false)
    ]);
    return {
      app: 'CourtLog',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { logs, rackets, supplies, checklist, theme, reminderCollapsed }
    };
  }

  async function importAll(payload) {
    if (!payload || !payload.data) {
      throw new Error('无效的备份文件格式');
    }
    const { logs = [], rackets = [], supplies = [], checklist = null, theme = 'dark' } = payload.data;
    await bulkReplace('rackets', rackets);
    await bulkReplace('supplies', supplies);
    await bulkReplace('logs', logs);
    if (checklist) await setMeta('checklist', checklist);
    await setMeta('theme', theme);
    await setMeta('initialized', true);
  }

  return {
    open,
    getAll,
    put,
    remove,
    clear,
    getMeta,
    setMeta,
    initIfEmpty,
    resetToDefault,
    exportAll,
    importAll,
    todayOffset
  };
})();
