'use strict';

const studentElement = id => document.getElementById(id);

function studentLaunch() {
  const url = window.GRADE_CONFIG?.webAppUrl;
  if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(url || '')) {
    const preview = studentElement('student-unconnected');
    const form = studentElement('student-app').content.querySelector('form').cloneNode(true);
    form.querySelectorAll('input, select, button').forEach(control => { control.disabled = true; });
    preview.append(form);
    preview.hidden = false;
    return;
  }
  const direct = studentElement('student-direct');
  direct.href = url;
  studentElement('student-direct-row').hidden = false;
  studentElement('launch-status').hidden = true;
  const frame = studentElement('student-frame');
  frame.src = url + '?embedded=1';
  frame.hidden = false;
}

function startLookup() {
  const form = studentElement('lookup-form');
  const status = studentElement('lookup-status');
  const result = studentElement('lookup-result');
  const submit = form.querySelector('button');
  let sequence = 0;
  function clearResult() {
    result.hidden = true;
    for (const id of ['scores', 'total', 'feedback']) studentElement(id).replaceChildren();
    studentElement('feedback-block').hidden = true;
  }
  function addRow(id, values) {
    const row = studentElement(id).insertRow();
    values.forEach(value => { row.insertCell().textContent = value; });
  }
  function reset() {
    sequence++;
    form.reset();
    status.textContent = '';
    submit.disabled = false;
    clearResult();
  }
  studentElement('lookup-clear').addEventListener('click', () => {
    reset();
    form.elements.group.focus();
  });
  window.addEventListener('pagehide', reset);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const version = ++sequence;
    clearResult();
    submit.disabled = true;
    status.textContent = '성적을 확인하는 중입니다.';
    const finish = reply => {
      if (version !== sequence) return;
      submit.disabled = false;
      if (!reply?.ok) {
        status.textContent = reply?.message || '연결에 실패했습니다. 다시 시도해 주세요.';
        return;
      }
      const {areas, total, feedback} = reply.data;
      areas.forEach(area => addRow('scores', [area.label, area.score, area.max]));
      addRow('total', ['총점', total.score, total.max]);
      studentElement('feedback').textContent = feedback;
      studentElement('feedback-block').hidden = !feedback;
      form.reset();
      result.hidden = false;
      status.textContent = '성적을 조회했습니다.';
    };
    google.script.run.withSuccessHandler(finish).withFailureHandler(() => finish())
      .studentLookup(Object.fromEntries(new FormData(form)));
  });
}

if (studentElement('student-launcher')) studentLaunch();
else startLookup();

