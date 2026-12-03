import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** Панель показана во всплывающем меню у объекта — всегда развёрнута, без сворачивания */
export const PanelInMenu = createContext(false);

interface Props {
  /** Ключ для запоминания свёрнутости */
  id: string;
  title: string;
  /** Короткий итог в заголовке, когда панель свёрнута */
  summary?: ReactNode;
  /** Элементы справа в заголовке (например, галочка «считать») — не сворачивают панель */
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

const storageKey = (id: string) => `homebuilder.collapsed.${id}`;

export function Panel(props: Props) {
  return useContext(PanelInMenu) ? <MenuPanel {...props} /> : <SidebarPanel {...props} />;
}

function MenuPanel({ title, actions, className, children }: Props) {
  return (
    <section className={`panel in-menu${className ? ` ${className}` : ''}`}>
      <div className="panel-head">
        <h2>{title}</h2>
        {actions}
      </div>
      <div className="panel-body">{children}</div>
    </section>
  );
}

function SidebarPanel({ id, title, summary, actions, className, children }: Props) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(storageKey(id)) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(id), collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [id, collapsed]);

  return (
    <section className={`panel${className ? ` ${className}` : ''}${collapsed ? ' collapsed' : ''}`}>
      <div className="panel-head">
        <button
          type="button"
          className="panel-toggle"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          title={collapsed ? 'Развернуть' : 'Свернуть'}
        >
          <span className="chevron" aria-hidden>
            {collapsed ? '▸' : '▾'}
          </span>
          <h2>{title}</h2>
          {collapsed && summary != null && <span className="panel-summary">{summary}</span>}
        </button>
        {actions}
      </div>
      {!collapsed && <div className="panel-body">{children}</div>}
    </section>
  );
}
