/**
 * @vitest-environment jsdom
 */

import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectorForm } from '../ConnectorForm';
import type { McpConnector } from '../types';

vi.mock('../../../helpers', () => ({
  t: (key: string) => key,
}));

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('ConnectorForm', () => {
  it('server-renders the edited connector\'s own values without waiting for effects', () => {
    const connector: McpConnector = {
      id: 'connector-1',
      name: 'Remote MCP',
      transport: 'remote',
      url: 'https://mcp.example.com/mcp',
      timeout: 45,
      status: 'stopped',
      tools: [],
    };

    const html = renderToString(
      <ConnectorForm
        editingConnector={connector}
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );

    // The initial form state is seeded from the connector on the very first
    // render, not filled in later by an effect, so the fields are already
    // populated in server-rendered markup.
    expect(html).toContain('https://mcp.example.com/mcp');
    expect(html).toContain('value="45"');
  });
});

describe('ConnectorForm edit fidelity', () => {
  function stdioConnector(): McpConnector {
    return {
      id: 'local-1',
      name: 'Local MCP',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'local-mcp'],
      status: 'stopped',
      tools: [],
    };
  }

  it('keeps a local connector on its own transport when the form opens', () => {
    // The form used to rewrite a stdio connector's transport to "remote" while
    // reading it in, so the form disagreed with the connector from the moment
    // it opened.
    const html = renderToString(
      <ConnectorForm editingConnector={stdioConnector()} onAdd={vi.fn()} onUpdate={vi.fn()} />,
    );

    expect(html).toContain('npx');
    expect(html).not.toContain('settings.mcp.remoteUrl');
  });

  it('preserves a remote connector\'s chosen transport', () => {
    const connector: McpConnector = {
      id: 'sse-1',
      name: 'SSE MCP',
      transport: 'sse',
      url: 'https://mcp.example.com/sse',
      status: 'stopped',
      tools: [],
    };

    const html = renderToString(
      <ConnectorForm editingConnector={connector} onAdd={vi.fn()} onUpdate={vi.fn()} />,
    );

    expect(html).toContain('settings.mcp.transportSse');
  });
});

describe('ConnectorForm args round-trip (#2419)', () => {
  function stdioConnector(): McpConnector {
    return {
      id: 'local-1',
      name: 'Local MCP',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'chrome-devtools-mcp@latest', '--browserUrl'],
      status: 'stopped',
      tools: [],
    };
  }

  it('renders args as a line-separated textarea, not a space-joined input', () => {
    const html = renderToString(
      <ConnectorForm editingConnector={stdioConnector()} onAdd={vi.fn()} onUpdate={vi.fn()} />,
    );

    // The JSX textarea element keeps each argument on its own line.
    expect(html).toContain('<textarea');
    expect(html).toContain('-y\nchrome-devtools-mcp@latest\n--browserUrl');
    // No space-joined blob ("-ychrome-devtools-mcp@latest") is ever produced.
    expect(html).not.toContain('-ychrome-devtools-mcp@latest');
  });

  it('round-trips edits: onUpdate receives a re-split args array', async () => {
    const onUpdate = vi.fn(async () => {});
    const { container } = render(
      <ConnectorForm
        editingConnector={stdioConnector()}
        onAdd={vi.fn()}
        onUpdate={onUpdate}
      />,
    );

    // args is the first textarea (it precedes env), and editing it and saving
    // must hand back a re-split args array.
    const textarea = container.querySelector('textarea');
    expect(textarea).toBeTruthy();
    fireEvent.change(textarea!, { target: { value: '-y\nchrome-devtools-mcp@latest\n--browserUrl\n--autoConnect' } });
    fireEvent.click(screen.getByText('settings.mcp.updateConnector'));

    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(onUpdate.mock.calls[0][0]).toBe('local-1');
    expect(onUpdate.mock.calls[0][1].args).toEqual([
      '-y',
      'chrome-devtools-mcp@latest',
      '--browserUrl',
      '--autoConnect',
    ]);
  });
});
