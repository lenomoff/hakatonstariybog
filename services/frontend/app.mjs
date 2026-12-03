import { newProject } from './store.mjs';

const views = {
  idea: { title: 'Какой результат вы хотите изменить?', intro: 'Опишите идею своими словами. ИКР — идеальный конечный результат: что получит человек, если его проблема исчезнет?', fields: [
    ['idea', 'Ваша идея', 'Что вы хотите создать и зачем?', 'Не начинайте со списка функций. Сначала опишите желаемое изменение.'],
    ['ikr', 'Идеальный конечный результат', 'Что человек сможет делать проще, быстрее или лучше?', 'Сформулируйте результат независимо от конкретной технологии.'] ] },
  problem: { title: 'Для кого существует эта проблема?', intro: 'Выберите конкретную ситуацию и людей, с которыми сможете поговорить. Наблюдение пока может быть гипотезой — это нормально.', fields: [
    ['audience', 'Кто ваш пользователь?', 'Кто, в какой ситуации и с какой задачей?', '«Все студенты» — слишком широкая группа для первого исследования.'],
    ['problem', 'Что у него сейчас не получается?', 'Опишите трудность и её последствия.', 'Что уже наблюдали лично, а что ещё предстоит проверить?'] ] },
  research: { title: 'Как вы проверите свою гипотезу?', intro: 'Составьте план самостоятельно. Начните с того, что пока неизвестно, и продумайте, какие реальные данные помогут принять решение.', fields: [
    ['hypothesis', 'Что хотите проверить?', 'Запишите гипотезу о проблеме пользователя.', 'Какой результат заставит вас пересмотреть предположение?'],
    ['participants', 'С кем поговорите?', 'Кого и где можете найти для исследования?', 'Выбирайте людей с опытом нужной ситуации.'],
    ['questions', 'О чём спросите?', 'Запишите вопросы о последнем реальном случае.', 'Избегайте вопросов, подсказывающих желаемый ответ.'],
    ['evidence', 'Как оцените результаты?', 'Что будет подтверждением или опровержением гипотезы?', 'Отделяйте фактические наблюдения от собственной интерпретации.'] ] }
};

// INTEGRATION: project-workspace — inject a real store and mentor through bootstrap.mjs.
export async function mountWorkspace({ store, mentor = null }) {
  const $ = selector => document.querySelector(selector);
  const workspace = $('#workspace');
  let project = null, view = 'overview', dirty = false, pending = false, saving = false, request = null;
  let generation = 0;
  const conversations = new Map();
  const showError = error => {
    $('#global-error').textContent = error?.message || 'Не удалось выполнить действие. Проверьте подключение и повторите.';
    $('#global-error').hidden = false;
  };
  const clearError = () => { $('#global-error').hidden = true; };
  const canLeave = () => !saving && (!dirty || window.confirm('Есть несохранённые изменения. Перейти без сохранения?'));
  const readDraft = () => {
    if (!project) return null;
    const form = $('#project-form');
    return form ? { ...project, ...Object.fromEntries(new FormData(form)) } : project;
  };
  const updateMentorControls = () => {
    const enabled = !!mentor && !!project && !pending;
    $('#mentor-input').disabled = !enabled;
    $('#mentor-send').disabled = !enabled;
    $('#mentor-send').textContent = pending ? 'Наставник думает…' : 'Отправить';
    $('#mentor-connection').textContent = mentor ? 'Подключён' : 'Не подключён';
    $('#mentor-notice').hidden = !!mentor;
    if (!$('#mentor-panel').classList.contains('open')) $('#mentor-toggle').textContent = mentor ? 'Открыть тренера' : 'Тренер не подключён';
  };
  const updateStatus = () => { $('#save-state').textContent = saving ? 'Сохранение…' : dirty ? 'Есть несохранённые изменения' : project ? 'Сохранено в этом браузере' : 'Проект ещё не создан'; };
  const setSaving = value => {
    saving = value;
    for (const element of document.querySelectorAll('#new-project, #project-select, #navigation button')) element.disabled = value;
    updateStatus();
  };
  const renderMessages = () => {
    const container = $('#messages'); container.replaceChildren();
    for (const message of conversations.get(project?.id) || []) {
      const box = document.createElement('div'); box.className = `message ${message.role}`;
      const name = document.createElement('strong'); name.textContent = message.role === 'user' ? 'Вы' : 'Наставник';
      const content = document.createElement('span'); content.textContent = message.content;
      box.append(name, content); container.append(box);
    }
  };
  const render = () => {
    clearError();
    for (const item of document.querySelectorAll('[data-view]')) {
      item.classList.toggle('active', item.dataset.view === view);
      if (item.dataset.view === view) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    }
    $('#breadcrumb').textContent = `Проект / ${{ overview: 'Обзор', idea: 'Идея и ИКР', problem: 'Проблема и аудитория', research: 'План исследования' }[view]}`;
    if (!project) {
      workspace.innerHTML = `<h1>Хорошие проекты начинаются с правильных вопросов.</h1><p class="intro">От первой мысли к проверенной проблеме. Создайте проект, опишите идею и подготовьте собственный план исследования.</p><form id="create-form" class="empty-form"><label class="field"><span>Как называется ваш проект?</span><input id="project-name" name="name" required maxlength="120" autocomplete="off" placeholder="Название можно изменить позже"></label><button class="button primary">Создать проект</button><p class="small-note">Пока только вы и ваша идея. Совместная работа команды появится после подключения сервера.</p></form>`;
      $('#create-form').addEventListener('input', () => { dirty = true; updateStatus(); });
      $('#create-form').addEventListener('submit', async event => {
        event.preventDefault(); const name = $('#project-name').value.trim();
        if (!name) { $('#project-name').setCustomValidity('Введите название проекта.'); $('#project-name').reportValidity(); return; }
        $('#project-name').setCustomValidity('');
        const button = event.currentTarget.querySelector('button'); button.disabled = true; setSaving(true);
        try { const saved = await store.save(newProject(name)); project = saved; dirty = false; view = 'idea'; await refreshProjects(); render(); }
        catch (error) { showError(error); button.disabled = false; }
        finally { setSaving(false); }
      });
      $('#project-name').addEventListener('input', event => event.target.setCustomValidity(''));
    } else if (view === 'overview') {
      const complete = [project.idea.trim() && project.ikr.trim(), project.audience.trim() && project.problem.trim(), project.hypothesis.trim() && project.participants.trim() && project.questions.trim() && project.evidence.trim()];
      const count = complete.filter(Boolean).length;
      const next = ['idea', 'problem', 'research'][complete.findIndex(value => !value)] || 'research';
      workspace.innerHTML = `<h1 id="project-heading"></h1><p class="intro">Здесь собирается ваша работа: от идеи до плана исследования. Заполняйте разделы в своём темпе и возвращайтесь к формулировкам, когда появятся новые данные.</p><div class="progress-section"><div class="progress-caption"><strong>Подготовка исследования</strong><span>${count} из 3 разделов</span></div><div class="progress-track" role="progressbar" aria-label="Заполненные разделы" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${count}"><div class="progress-fill" style="width:${count / 3 * 100}%"></div></div><div class="progress-steps"><span>Идея и ИКР</span><span>Проблема</span><span>План исследования</span></div></div><section class="next-step"><h2>${count === 3 ? 'План записан. Пора проверить его на практике.' : 'Сделайте следующий небольшой шаг'}</h2><p>${count === 3 ? 'Заполнение формы ещё не подтверждает гипотезу. Проведите исследование и вернитесь к своим предположениям с результатами.' : 'Начните со своей формулировки. Её не нужно делать идеальной с первой попытки.'}</p><button id="next-step" class="button">${count === 3 ? 'Перечитать план' : 'Продолжить работу'}</button></section><section class="overview-details"><h2>Что уже сформулировано</h2><dl id="project-summary"></dl></section>`;
      $('#project-heading').textContent = project.name;
      const labels = [['idea', 'Идея'], ['audience', 'Аудитория'], ['problem', 'Проблема'], ['hypothesis', 'Гипотеза']];
      for (const [key, label] of labels) {
        const row = document.createElement('div'); row.className = 'summary-row';
        const dt = document.createElement('dt'); dt.textContent = label;
        const dd = document.createElement('dd'); dd.textContent = project[key] || 'Пока не сформулировано';
        row.append(dt, dd); $('#project-summary').append(row);
      }
      $('#next-step').onclick = () => navigate(next);
    } else {
      const config = views[view];
      workspace.innerHTML = `<h1>${config.title}</h1><p class="intro">${config.intro}</p><form id="project-form" class="workspace-form">${view === 'idea' ? '<label class="field"><span>Название проекта</span><input name="name" required maxlength="120"></label>' : ''}${config.fields.map(([key, label, placeholder, hint]) => `<label class="field"><span>${label}</span><textarea name="${key}" maxlength="12000" rows="4" placeholder="${placeholder}"></textarea><small>${hint}</small></label>`).join('')}<div class="form-actions"><button class="button primary" type="submit">Сохранить изменения</button><button class="text-button" type="button" id="go-overview">Вернуться к обзору</button><span class="save-result" id="save-result" role="status" aria-live="polite"></span></div><p class="draft-notice">Сохраняйте свои формулировки, даже если пока не уверены в них. Проверка гипотезы происходит во время исследования.</p></form>`;
      for (const element of $('#project-form').elements) if (element.name) element.value = project[element.name] || '';
      $('#project-form').addEventListener('input', () => { dirty = true; $('#save-result').textContent = ''; updateStatus(); });
      $('#project-form').addEventListener('submit', async event => {
        event.preventDefault(); const button = event.currentTarget.querySelector('[type=submit]'); button.disabled = true; clearError(); setSaving(true);
        try { project = await store.save(readDraft()); dirty = false; await refreshProjects(); $('#save-result').textContent = 'Изменения сохранены'; updateStatus(); }
        catch (error) { showError(error); }
        finally { button.disabled = false; setSaving(false); }
      });
      $('#go-overview').onclick = () => navigate('overview');
    }
    updateStatus(); updateMentorControls(); renderMessages();
  };
  function navigate(next) {
    if (!canLeave()) return;
    dirty = false; view = next; render(); workspace.focus();
  }
  async function refreshProjects() {
    const projects = await store.list();
    const select = $('#project-select'); select.replaceChildren(new Option('Новый проект', ''));
    for (const entry of projects) select.add(new Option(entry.name, entry.id));
    select.value = project?.id || '';
  }
  const cancelRequest = () => { generation++; request?.abort(); pending = false; $('#mentor-input').value = ''; };
  $('#new-project').onclick = () => {
    if (!canLeave()) return;
    cancelRequest(); project = null; dirty = false; view = 'overview'; $('#project-select').value = ''; render(); $('#project-name').focus();
  };
  $('#navigation').addEventListener('click', event => { const button = event.target.closest('[data-view]'); if (button) navigate(button.dataset.view); });
  $('.brand').addEventListener('click', event => { event.preventDefault(); navigate('overview'); });
  $('#project-select').addEventListener('change', async event => {
    const id = event.target.value;
    if (!canLeave()) { event.target.value = project?.id || ''; return; }
    try { const loaded = id ? await store.load(id) : null; cancelRequest(); project = loaded; dirty = false; view = 'overview'; render(); }
    catch (error) { event.target.value = project?.id || ''; showError(error); }
  });
  $('#mentor-form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = $('#mentor-input'); const content = input.value.trim();
    if (!mentor || !project || !content || pending) return;
    const history = conversations.get(project.id) || [];
    const proposedMessages = [...history, { role: 'user', content }];
    const context = structuredClone(readDraft());
    const currentGeneration = ++generation;
    request = new AbortController(); pending = true; updateMentorControls(); clearError();
    try {
      const response = await mentor.ask({ project: context, stage: view, messages: structuredClone(proposedMessages), signal: request.signal });
      if (currentGeneration !== generation) return;
      if (!response || typeof response.message !== 'string' || !response.message.trim()) throw new Error('Наставник вернул пустой ответ. Ваш вопрос сохранён в поле — попробуйте ещё раз.');
      conversations.set(project.id, [...proposedMessages, { role: 'assistant', content: response.message }]);
      input.value = ''; renderMessages(); $('#mentor-body').scrollTop = $('#mentor-body').scrollHeight;
    } catch (error) { if (currentGeneration === generation && error.name !== 'AbortError') showError(error); }
    finally { if (currentGeneration === generation) { pending = false; updateMentorControls(); } }
  });
  $('#mentor-toggle').onclick = () => {
    const open = $('#mentor-panel').classList.toggle('open');
    $('#mentor-toggle').setAttribute('aria-expanded', String(open)); $('#mentor-toggle').textContent = open ? 'Закрыть тренера' : mentor ? 'Открыть тренера' : 'Тренер не подключён';
  };
  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  render();
  try { await refreshProjects(); } catch (error) { showError(error); }
}
