import type { NimiAppScope, NimiShellElement } from '@nimiplatform/app-shell';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { SAMPLE_CREATIVE_IDEA } from '@/nimi/director';
import { setRequireRuntimeOverride } from '@/nimi/runtime';

function mountSiblingShell(): NimiShellElement {
  const existing = document.querySelector('nimi-shell');
  if (existing) return existing as unknown as NimiShellElement;
  const shell = document.createElement('nimi-shell');
  shell.setAttribute('app-id', 'io.github.nimiplatform.invokeai');
  document.body.prepend(shell);
  return shell as unknown as NimiShellElement;
}

describe('InvokeAI Studio App — UI, AI Director apply flow & transient disconnect retention', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setRequireRuntimeOverride(null);
    mountSiblingShell();
  });

  afterEach(() => {
    setRequireRuntimeOverride(null);
    document.querySelector('nimi-shell')?.remove();
  });

  it('mounts local-first studio with 4 starter artworks, canvas, and zero permanent model pills', () => {
    render(<App />);

    expect(screen.getByTestId('inv-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('4');
    expect(screen.getByTestId('inv-open-ai-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('inv-ai-drawer')).not.toBeInTheDocument();

    // Non-intrusive contract: no <nimi-model-pill> outside the on-demand AI drawer
    expect(document.querySelectorAll('nimi-model-pill')).toHaveLength(0);
  });

  it('opens AI Studio drawer, directs Kyoto woodworking recipe, applies it, and increments gallery count', async () => {
    const streamTurn = vi.fn(async () => ({
      cancel: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'delta',
          sequence: '1',
          traceId: 'trace-ui',
          itemIndex: 0,
          text:
            '```json\n' +
            JSON.stringify({
              title: 'Kyoto Cedar Workshop',
              positivePrompt:
                'Sunlit Kyoto woodworking studio with curled cedar shavings, gleaming brass hand planes, warm morning window beams, 35mm film grain',
              negativePrompt: 'plastic textures, neon colors, watermark',
              styleTags: ['kyoto', 'woodworking', '35mm-film'],
              cfgScale: 8,
              steps: 32,
              width: 768,
              height: 512,
              palette: ['#1b1511', '#6e4929', '#d69c52', '#f8d288', '#3c4c54'],
              compositionNotes: 'Diagonal morning sunbeam highlighting the brass plane.',
            }) +
            '\n```',
        };
        yield {
          type: 'completed',
          sequence: '2',
          traceId: 'trace-ui',
          finishReason: 'stop',
        };
      },
    }));

    const fakeScope = {
      signal: new AbortController().signal,
      client: { ai: { text: { streamTurn } } },
    } as unknown as NimiAppScope;

    setRequireRuntimeOverride(async () => ({ ok: true, scope: fakeScope }));

    render(<App />);
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('4');

    // Open AI Studio Drawer
    fireEvent.click(screen.getByTestId('inv-open-ai-btn'));
    const drawer = screen.getByTestId('inv-ai-drawer');
    expect(drawer).toBeInTheDocument();

    // Both model pills live exclusively inside the drawer
    const pills = drawer.querySelectorAll('nimi-model-pill');
    expect(pills).toHaveLength(2);
    expect(pills[0]?.getAttribute('slot-id')).toBe('prompt_architect');
    expect(pills[1]?.getAttribute('slot-id')).toBe('image_canvas');

    // Fill sample creative idea
    fireEvent.click(screen.getByTestId('inv-ai-sample-btn'));
    expect(screen.getByTestId('inv-ai-input')).toHaveValue(SAMPLE_CREATIVE_IDEA);

    // Direct structured recipe via prompt_architect
    fireEvent.click(screen.getByTestId('inv-ai-generate-btn'));
    const applyBtn = await screen.findByTestId('inv-ai-apply-btn');
    expect(applyBtn).toBeInTheDocument();

    // Apply Recipe & Add to Gallery -> updates workbench & increments gallery count to 5
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('5');
    });
    expect(screen.getByTestId('inv-positive-prompt')).toHaveValue(
      'Sunlit Kyoto woodworking studio with curled cedar shavings, gleaming brass hand planes, warm morning window beams, 35mm film grain',
    );
  });

  it('displays inv-ai-error when AI response cannot be parsed into a recipe', async () => {
    const streamTurn = vi.fn(async () => ({
      cancel: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'delta',
          sequence: '1',
          traceId: 'trace-err',
          itemIndex: 0,
          text: 'Sorry, not structured json at all',
        };
        yield { type: 'completed', sequence: '2', traceId: 'trace-err', finishReason: 'stop' };
      },
    }));

    const fakeScope = {
      signal: new AbortController().signal,
      client: { ai: { text: { streamTurn } } },
    } as unknown as NimiAppScope;

    setRequireRuntimeOverride(async () => ({ ok: true, scope: fakeScope }));

    render(<App />);
    fireEvent.click(screen.getByTestId('inv-open-ai-btn'));
    fireEvent.click(screen.getByTestId('inv-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('inv-ai-generate-btn'));

    expect(await screen.findByTestId('inv-ai-error')).toBeInTheDocument();
  });

  it('switches between Linear Canvas and Node Workflow and retains all local state on transient disconnect', () => {
    const shell = mountSiblingShell();
    render(<App />);

    // Edit prompt locally and save snapshot so gallery increments to 5
    const promptArea = screen.getByTestId('inv-positive-prompt');
    fireEvent.change(promptArea, { target: { value: 'Rainy lantern alley in Kanazawa' } });
    fireEvent.click(screen.getByTestId('inv-save-gallery-btn'));
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('5');

    // Toggle to Node Workflow view and back
    fireEvent.click(screen.getByTestId('inv-mode-workflow'));
    expect(screen.getByTestId('inv-workflow-view')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('inv-mode-linear'));
    expect(screen.getByTestId('inv-canvas')).toBeInTheDocument();

    // Dispatch transient disconnect on sibling <nimi-shell>
    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    // Local canvas, prompt edits, and gallery items remain completely intact
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('5');
    expect(screen.getByTestId('inv-positive-prompt')).toHaveValue(
      'Rainy lantern alley in Kanazawa',
    );
    expect(screen.getByTestId('inv-canvas')).toBeInTheDocument();
  });

  it('generates an optional Runtime image via image_canvas slot and adds it to Gallery', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const fakeScope = {
      signal: new AbortController().signal,
      client: {
        ai: {
          scenarioJobs: {
            submit: vi.fn(async () => ({
              job: {
                jobId: 'job-ui-img',
                scenarioType: 'image-generate',
                status: 'completed',
                progressPercent: 100,
                progressCurrentStep: 1,
                progressTotalSteps: 1,
                reasonCode: '',
                reasonDetail: '',
                artifacts: [
                  {
                    artifactRole: 'primary',
                    artifactId: 'art-ui-1',
                    mimeType: 'image/png',
                    bytes: pngBytes,
                    sizeBytes: pngBytes.byteLength,
                    sha256: 'abc',
                    durationMs: 0,
                    width: 768,
                    height: 512,
                    sampleRateHz: 0,
                    channels: 0,
                    seed: 777,
                  },
                ],
                traceId: 'trace-img-ui',
                createdAt: null,
                updatedAt: null,
              },
            })),
            subscribe: vi.fn(),
            get: vi.fn(),
            cancel: vi.fn(),
          },
          artifacts: { read: vi.fn() },
        },
      },
    } as unknown as NimiAppScope;

    setRequireRuntimeOverride(async () => ({ ok: true, scope: fakeScope }));

    render(<App />);
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('4');

    fireEvent.click(screen.getByTestId('inv-open-ai-btn'));
    fireEvent.click(screen.getByTestId('inv-ai-image-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('5');
    });
  });

  it('does not overwrite subsequent user canvas edits when an older async Runtime generation finishes late', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    let resolveSubmit: ((value: unknown) => void) | null = null;
    const submit = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    const fakeScope = {
      signal: new AbortController().signal,
      client: {
        ai: {
          scenarioJobs: {
            submit,
            subscribe: vi.fn(),
            get: vi.fn(),
            cancel: vi.fn(),
          },
          artifacts: { read: vi.fn() },
        },
      },
    } as unknown as NimiAppScope;

    setRequireRuntimeOverride(async () => ({ ok: true, scope: fakeScope }));

    render(<App />);
    fireEvent.click(screen.getByTestId('inv-open-ai-btn'));
    fireEvent.click(screen.getByTestId('inv-ai-image-btn'));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledTimes(1);
    });

    // User switches canvas to another starter asset ("Ceramic Tea Still Life") while generation is in flight!
    fireEvent.click(screen.getByText('Ceramic Tea Still Life'));
    expect((screen.getByTestId('inv-positive-prompt') as HTMLTextAreaElement).value).toContain(
      'stoneware kyusu teapot',
    );

    // Now the older async generation completes!
    resolveSubmit!({
      job: {
        jobId: 'job-stale-1',
        scenarioType: 'image-generate',
        status: 'completed',
        progressPercent: 100,
        progressCurrentStep: 1,
        progressTotalSteps: 1,
        reasonCode: '',
        reasonDetail: '',
        artifacts: [
          {
            artifactRole: 'primary',
            artifactId: 'art-stale-1',
            mimeType: 'image/png',
            bytes: pngBytes,
            sizeBytes: pngBytes.byteLength,
            sha256: 'abc',
            durationMs: 0,
            width: 512,
            height: 512,
            sampleRateHz: 0,
            channels: 0,
            seed: 31337,
          },
        ],
        traceId: 'trace-stale',
        createdAt: null,
        updatedAt: null,
      },
    });

    // Staged notice appears, Gallery receives the generated asset, AND active Ceramic Tea recipe/canvas is NOT overwritten!
    expect(await screen.findByTestId('inv-ai-staged-result')).toBeInTheDocument();
    expect(screen.getByTestId('inv-gallery-count')).toHaveTextContent('5');
    expect((screen.getByTestId('inv-positive-prompt') as HTMLTextAreaElement).value).toContain(
      'stoneware kyusu teapot',
    );
  });
});
