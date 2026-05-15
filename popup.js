const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const targetPos = document.getElementById('targetPos');
const nextClick = document.getElementById('nextClick');
const intervalInput = document.getElementById('intervalInput');
const btnSelect = document.getElementById('btnSelect');
const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');

let state = {
  running: false,
  targetX: null,
  targetY: null,
  tabId: null,
  intervalMinutes: 21
};

// 加载保存的状态
chrome.storage.local.get(['autoClickerState'], (result) => {
  if (result.autoClickerState) {
    state = { ...state, ...result.autoClickerState };
    intervalInput.value = state.intervalMinutes || 21;
    updateUI();
  }
});

// 间隔输入变化时保存
intervalInput.addEventListener('change', () => {
  let val = parseInt(intervalInput.value, 10);
  if (isNaN(val) || val < 1) val = 1;
  if (val > 1440) val = 1440;
  intervalInput.value = val;
  state.intervalMinutes = val;
  chrome.storage.local.set({ autoClickerState: state });
});

// 更新界面
function updateUI() {
  if (state.targetX !== null && state.targetY !== null) {
    targetPos.textContent = `(${state.targetX}, ${state.targetY})`;
    btnStart.disabled = false;
  }

  if (state.running) {
    statusDot.classList.add('active');
    statusText.textContent = '运行中';
    btnSelect.style.display = 'none';
    btnStart.style.display = 'none';
    btnStop.style.display = 'block';
    updateNextClick();
  } else {
    statusDot.classList.remove('active');
    statusText.textContent = '未运行';
    btnSelect.style.display = 'block';
    btnStart.style.display = 'block';
    btnStop.style.display = 'none';
    nextClick.textContent = '-';
  }
}

// 更新下次点击时间
function updateNextClick() {
  chrome.alarms.get('autoClickerAlarm', (alarm) => {
    if (alarm) {
      const nextTime = new Date(alarm.scheduledTime);
      nextClick.textContent = nextTime.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    }
  });
}

// 选择位置
btnSelect.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  state.tabId = tab.id;

  // 注入内容脚本并进入选择模式
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: startPickerMode
  });

  // 关闭弹窗，让用户在页面上点击
  window.close();
});

// 开始
btnStart.addEventListener('click', async () => {
  if (state.targetX === null || state.targetY === null) return;

  let val = parseInt(intervalInput.value, 10);
  if (isNaN(val) || val < 1) val = 1;
  state.intervalMinutes = val;
  state.running = true;
  chrome.storage.local.set({ autoClickerState: state });

  // 在目标位置注入标记
  injectMarker(state.tabId, state.targetX, state.targetY);

  // 通过 background 启动定时器
  chrome.runtime.sendMessage({
    action: 'start',
    targetX: state.targetX,
    targetY: state.targetY,
    tabId: state.tabId,
    intervalMinutes: state.intervalMinutes
  });

  updateUI();
});

// 停止
btnStop.addEventListener('click', () => {
  state.running = false;
  chrome.storage.local.set({ autoClickerState: state });

  chrome.runtime.sendMessage({ action: 'stop' });

  updateUI();
});

// 注入悬浮标记到目标位置
function injectMarker(tabId, x, y) {
  chrome.scripting.executeScript({
    target: { tabId },
    func: (px, py) => {
      // 移除旧标记
      document.getElementById('auto-clicker-marker')?.remove();
      document.getElementById('auto-clicker-marker-style')?.remove();

      const style = document.createElement('style');
      style.id = 'auto-clicker-marker-style';
      style.textContent = `
        @keyframes autoClickerMarkerPulse {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.9; }
          50% { transform: translate(-50%, -50%) scale(1.3); opacity: 0.5; }
        }
      `;
      document.head.appendChild(style);

      const marker = document.createElement('div');
      marker.id = 'auto-clicker-marker';
      marker.style.cssText = `
        position: fixed;
        left: ${px}px;
        top: ${py}px;
        width: 20px;
        height: 20px;
        transform: translate(-50%, -50%);
        z-index: 2147483646;
        pointer-events: none;
      `;

      // 外圈
      const ring = document.createElement('div');
      ring.style.cssText = `
        position: absolute;
        inset: 0;
        border: 2px solid #f38ba8;
        border-radius: 50%;
        animation: autoClickerMarkerPulse 2s ease-in-out infinite;
      `;

      // 中心点
      const dot = document.createElement('div');
      dot.style.cssText = `
        position: absolute;
        left: 50%;
        top: 50%;
        width: 6px;
        height: 6px;
        background: #f38ba8;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        box-shadow: 0 0 6px #f38ba8;
      `;

      marker.appendChild(ring);
      marker.appendChild(dot);
      document.body.appendChild(marker);
    },
    args: [x, y]
  }).catch(() => {});
}

// 注入到页面中执行的选择模式函数
function startPickerMode() {
  // 创建覆盖层提示
  const overlay = document.createElement('div');
  overlay.id = 'auto-clicker-picker-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    z-index: 2147483647;
    cursor: crosshair;
    background: rgba(0,0,0,0.15);
  `;

  const tip = document.createElement('div');
  tip.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #1e1e2e;
    color: #89b4fa;
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 14px;
    font-family: sans-serif;
    z-index: 2147483647;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  `;
  tip.textContent = '请点击目标位置 (按 ESC 取消)';

  // 十字准星
  const crosshair = document.createElement('div');
  crosshair.style.cssText = `
    position: fixed;
    pointer-events: none;
    z-index: 2147483647;
  `;

  const hLine = document.createElement('div');
  hLine.style.cssText = `
    position: fixed;
    height: 1px;
    background: #f38ba8;
    pointer-events: none;
    left: 0; right: 0;
    z-index: 2147483647;
  `;

  const vLine = document.createElement('div');
  vLine.style.cssText = `
    position: fixed;
    width: 1px;
    background: #f38ba8;
    pointer-events: none;
    top: 0; bottom: 0;
    z-index: 2147483647;
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(tip);
  document.body.appendChild(hLine);
  document.body.appendChild(vLine);

  function onMouseMove(e) {
    hLine.style.top = e.clientY + 'px';
    vLine.style.left = e.clientX + 'px';
  }

  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    cleanup();

    const px = e.clientX;
    const py = e.clientY;

    // 直接写入 storage（popup 已关闭，消息无法送达）
    chrome.storage.local.get(['autoClickerState'], (result) => {
      const st = result.autoClickerState || {};
      st.targetX = px;
      st.targetY = py;
      chrome.storage.local.set({ autoClickerState: st });
    });

    // 显示悬浮标记
    document.getElementById('auto-clicker-marker')?.remove();
    document.getElementById('auto-clicker-marker-style')?.remove();

    const style = document.createElement('style');
    style.id = 'auto-clicker-marker-style';
    style.textContent = `
      @keyframes autoClickerMarkerPulse {
        0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.9; }
        50% { transform: translate(-50%, -50%) scale(1.3); opacity: 0.5; }
      }
    `;
    document.head.appendChild(style);

    const marker = document.createElement('div');
    marker.id = 'auto-clicker-marker';
    marker.style.cssText = `
      position: fixed;
      left: ${px}px;
      top: ${py}px;
      width: 20px;
      height: 20px;
      transform: translate(-50%, -50%);
      z-index: 2147483646;
      pointer-events: none;
    `;

    const ring = document.createElement('div');
    ring.style.cssText = `
      position: absolute;
      inset: 0;
      border: 2px solid #f38ba8;
      border-radius: 50%;
      animation: autoClickerMarkerPulse 2s ease-in-out infinite;
    `;

    const dot = document.createElement('div');
    dot.style.cssText = `
      position: absolute;
      left: 50%;
      top: 50%;
      width: 6px;
      height: 6px;
      background: #f38ba8;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      box-shadow: 0 0 6px #f38ba8;
    `;

    marker.appendChild(ring);
    marker.appendChild(dot);
    document.body.appendChild(marker);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      cleanup();
    }
  }

  function cleanup() {
    overlay.remove();
    tip.remove();
    hLine.remove();
    vLine.remove();
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
  }

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
}
