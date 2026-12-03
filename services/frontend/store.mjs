const prefix = 'pdlc.workspace.v1.';
export const fields = ['name', 'idea', 'ikr', 'audience', 'problem', 'hypothesis', 'participants', 'questions', 'evidence'];

export function newProject(name, id = crypto.randomUUID()) {
  return { id, revision: 0, updatedAt: '', ...Object.fromEntries(fields.map(key => [key, ''])), name: name.trim() };
}

function validate(project) {
  if (!project || typeof project.id !== 'string' || !project.id || typeof project.updatedAt !== 'string' || !Number.isInteger(project.revision) || project.revision < 0 || !fields.every(key => typeof project[key] === 'string')) {
    throw new Error('Сохранённый проект повреждён. Данные не перезаписаны.');
  }
  return project;
}

// INTEGRATION: project-workspace — local prototype adapter, not shared backend storage.
export function createLocalStore(storage) {
  return {
    async list() {
      const projects = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(prefix)) projects.push(validate(JSON.parse(storage.getItem(key))));
      }
      return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async load(id) {
      const value = storage.getItem(prefix + id);
      if (!value) throw new Error('Проект не найден в этом браузере.');
      return validate(JSON.parse(value));
    },
    async save(project) {
      validate(project);
      if (!project.name.trim() || project.name.length > 120 || fields.some(key => project[key].length > 12000)) throw new Error('Проверьте название и длину полей проекта.');
      const previous = storage.getItem(prefix + project.id);
      if (previous && validate(JSON.parse(previous)).revision !== project.revision) throw new Error('Проект изменён в другой вкладке. Скопируйте свои правки и откройте сохранённую версию заново.');
      if (!previous && project.revision !== 0) throw new Error('Сохранённая версия исчезла. Ваши правки остались в форме.');
      const saved = { ...project, revision: project.revision + 1, updatedAt: new Date().toISOString() };
      storage.setItem(prefix + project.id, JSON.stringify(saved));
      return saved;
    }
  };
}
