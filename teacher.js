'use strict';

const element = id => document.getElementById(id);

function launchTeacher() {
  const url = window.GRADE_CONFIG?.webAppUrl;
  if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(url || '')) {
    const preview = element('teacher-unconnected');
    const form = element('teacher-app').content.querySelector('form').cloneNode(true);
    form.querySelectorAll('input, button').forEach(control => { control.disabled = true; });
    preview.append(form);
    preview.hidden = false;
    return;
  }
  element('teacher-launch-status').textContent = '등록된 소속 고등학교와 이름을 입력해 담당 반을 관리하세요.';
  const link = element('teacher-link');
  link.href = url + '?view=teacher';
  link.hidden = false;
}

function rpc(method, request) {
  return new Promise((resolve, reject) => {
    const call = google.script.run.withSuccessHandler(reply => {
      if (reply?.ok) resolve(reply.data);
      else reject(new Error(reply?.message || '작업에 실패했습니다.'));
    }).withFailureHandler(() => reject(new Error('서비스 연결을 확인해 주세요.')));
    if (method === 'init') call.teacherInit(request);
    else if (method === 'logout') call.teacherLogout(request);
    else call.teacherRequest(request);
  });
}

function drawTable(table, headings, rows) {
  table.replaceChildren();
  const head = table.createTHead().insertRow();
  headings.forEach(label => {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    head.append(cell);
  });
  const body = table.createTBody();
  rows.forEach(values => {
    const row = body.insertRow();
    values.forEach(value => {
      const cell = row.insertCell();
      if (value instanceof HTMLElement) cell.append(value);
      else cell.textContent = value;
    });
  });
}

function drawScores(table, students, edit) {
  const areas = students[0]?.areas || [];
  const headings = ['번호', '이름', ...areas.map(area => area.label + ' / ' + area.max), '총점'];
  if (edit) headings.push('피드백');
  drawTable(table, headings, students.map(student => {
    const values = [student.number, student.name, ...student.areas.map(area => area.score),
      student.total.score + ' / ' + student.total.max];
    if (edit) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = student.feedback ? '수정' : '작성';
      button.setAttribute('aria-label', student.name + ' 피드백 ' + button.textContent);
      button.addEventListener('click', () => edit(student));
      values.push(button);
    }
    return values;
  }));
}

function readCsv(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('선택한 파일을 읽을 수 없습니다.'));
    reader.readAsDataURL(file);
  });
}

function koreaLocal(value) {
  return value ? new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 16) : '';
}

function teacherApp() {
  const select = element('group');
  const dashboard = element('dashboard');
  const status = element('teacher-status');
  const preview = element('preview');
  const upload = element('csv');
  const feedbackForm = element('feedback-form');
  const publication = element('publication-form');
  const reload = element('reload');
  const entry = element('teacher-entry');
  const entryForm = element('teacher-entry-form');
  const teacherControls = element('teacher-controls');
  let token = '';
  let selectedFile = null;
  let feedbackStudent = null;
  let busy = false;

  async function run(work) {
    if (busy) return;
    busy = true;
    status.textContent = '처리 중입니다.';
    const controls = [...document.querySelectorAll('button, input, select, textarea')];
    controls.forEach(control => { control.disabled = true; });
    try { status.textContent = (await work()) || ''; }
    catch (error) {
      if (error.message === '교사 접속을 다시 진행해 주세요.') resetTeacher();
      status.textContent = error.message;
    }
    finally {
      controls.forEach(control => { control.disabled = false; });
      busy = false;
    }
  }

  const request = (action, payload = {}) => rpc('request', {action, group: select.value, token, ...payload});

  function closePreview() {
    selectedFile = null;
    preview.hidden = true;
    element('preview-table').replaceChildren();
    upload.value = '';
  }

  function editFeedback(student) {
    if (busy) return;
    feedbackStudent = student;
    element('feedback-label').firstChild.textContent = student.number + ' ' + student.name + ' 피드백';
    const input = element('feedback-input');
    input.value = student.feedback;
    feedbackForm.hidden = false;
    input.focus();
  }

  async function refresh() {
    feedbackForm.hidden = true;
    feedbackStudent = null;
    const state = await request('view');
    publication.elements.start.value = koreaLocal(state.start);
    publication.elements.end.value = koreaLocal(state.end);
    element('publication').textContent = state.open ? '공개 중' : state.enabled ? '현재 비공개 · 공개 일정 설정됨' : '비공개';
    drawScores(element('current-table'), state.students, editFeedback);
    dashboard.hidden = false;
    return state.students.length ? '' : '현재 등록된 학생이 없습니다.';
  }

  async function apply(action, payload) {
    const result = await request(action, payload);
    if (action === 'register') closePreview();
    try { await refresh(); }
    catch (error) {
      dashboard.hidden = true;
      return result.message + ' · 화면 갱신 실패. 반 정보를 다시 불러오세요.';
    }
    return result.message;
  }

  function resetTeacher() {
    token = '';
    select.options.length = 1;
    select.value = '';
    teacherControls.hidden = true;
    reload.hidden = true;
    dashboard.hidden = true;
    feedbackForm.hidden = true;
    element('current-table').replaceChildren();
    element('log-table').replaceChildren();
    element('feedback-input').value = '';
    feedbackStudent = null;
    closePreview();
    entryForm.reset();
    entry.hidden = false;
  }

  entryForm.addEventListener('submit', event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(entryForm));
    run(async () => {
      const account = await rpc('init', input);
      token = account.token;
      account.groups.forEach(group => select.add(new Option(group + '반', group)));
      entryForm.reset();
      entry.hidden = true;
      teacherControls.hidden = false;
      return '담당 수강반을 선택해 주세요.';
    });
  });

  element('teacher-logout').addEventListener('click', () => run(async () => {
    try { await rpc('logout', token); }
    finally { resetTeacher(); }
    return '교사 접속을 종료했습니다.';
  }));

  select.addEventListener('change', () => run(async () => {
    closePreview();
    dashboard.hidden = true;
    element('current-table').replaceChildren();
    element('log-table').replaceChildren();
    reload.hidden = !select.value;
    return select.value ? refresh() : '담당 수강반을 선택해 주세요.';
  }));

  reload.addEventListener('click', () => run(refresh));

  function previewFile(file) {
    if (!file || busy || !select.value) return;
    run(async () => {
      closePreview();
      if (!/\.csv$/i.test(file.name) || file.size === 0 || file.size > 262144) {
        throw new Error('256 KiB 이하의 UTF-8 CSV 파일을 선택해 주세요.');
      }
      const payload = {filename: file.name, base64: await readCsv(file)};
      const students = await request('preview', payload);
      drawScores(element('preview-table'), students);
      element('preview-title').textContent = file.name + ' · ' + students.length + '명';
      selectedFile = payload;
      preview.hidden = false;
      return '미리보기를 확인한 뒤 등록해 주세요.';
    });
  }
  upload.addEventListener('change', () => previewFile(upload.files[0]));
  const drop = element('drop');
  drop.addEventListener('dragover', event => { event.preventDefault(); if (!busy) drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', event => {
    event.preventDefault();
    drop.classList.remove('over');
    if (event.dataTransfer.files.length !== 1) {
      if (!busy) status.textContent = 'CSV 파일을 한 개씩 선택해 주세요.';
      return;
    }
    previewFile(event.dataTransfer.files[0]);
  });

  element('register').addEventListener('click', () => {
    if (selectedFile) run(() => apply('register', selectedFile));
  });
  feedbackForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!feedbackStudent) return;
    const {number, name} = feedbackStudent;
    run(() => apply('feedback', {number, name, feedback: element('feedback-input').value}));
  });
  publication.addEventListener('submit', event => {
    event.preventDefault();
    const start = publication.elements.start.value;
    const end = publication.elements.end.value;
    run(() => apply('publish', {start, end}));
  });
  element('stop').addEventListener('click', () => run(() => apply('stop')));
  element('logs').addEventListener('click', () => run(async () => {
    const records = await request('logs');
    drawTable(element('log-table'), ['일시 (한국 시간)', '반', '교사', '작업', '결과', '원본 ID', '상세'],
      records.map(([time, ...values]) => {
        const date = new Date(time);
        return [Number.isFinite(+date) ? date.toLocaleString('ko-KR', {timeZone: 'Asia/Seoul'}) : time, ...values];
      }));
    return records.length ? '최근 기록을 불러왔습니다.' : '기록이 없습니다.';
  }));

  window.addEventListener('pagehide', resetTeacher);
  window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload(); });
}

if (element('teacher-launcher')) launchTeacher();
else teacherApp();

