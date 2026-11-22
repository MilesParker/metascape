// @vitest-environment jsdom
// SPDX-License-Identifier: EPL-2.0
import { defineModel, int, ManualScheduler, Runner, vector } from '@metascape/engine';
import { useParameterController, type ParameterController } from '@metascape/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TooltipProvider } from '../ui/primitives';
import { ParametersPanel } from './ParametersPanel';

afterEach(cleanup);

// The sliders measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const labels = ['A', 'B', 'C'];
const model = defineModel({
  name: 'matrix',
  parameters: {
    count: int(5, { min: 1, max: 10 }),
    matrixH: vector([1, 2, 3], { label: 'High', labels, min: 0, max: 100 }),
    matrixM: vector([4, 5, 6], { label: 'Medium', labels, min: 0, max: 100 }),
    pair: vector([7, 8], { label: 'Pair', items: 'int' }),
  },
  build() {},
});

function panel() {
  const runner = new Runner(model, { scheduler: new ManualScheduler(), seed: 1 });
  let controller!: ParameterController;
  function Harness() {
    controller = useParameterController(model, runner);
    return (
      <TooltipProvider>
        <ParametersPanel controller={controller} />
      </TooltipProvider>
    );
  }
  render(<Harness />);
  return { runner, controller: () => controller };
}

describe('ParametersPanel, vector parameters', () => {
  it('shows vectors of one size and labels as a table, one row each, and another size as another', () => {
    panel();
    expect(screen.getAllByText('A')).toHaveLength(1);
    expect(screen.getByText('High')).toBeTruthy();
    expect(screen.getByText('Medium')).toBeTruthy();
    expect(screen.getByLabelText('High B')).toHaveProperty('value', '2');
    expect(screen.getByLabelText('Medium C')).toHaveProperty('value', '6');
    // The pair has two items, with no labels of its own, so it has a table of its own.
    expect(screen.getByLabelText('Pair 2')).toHaveProperty('value', '8');
    expect(screen.getAllByText('1')).toHaveLength(1);
  });

  it('sets the whole vector when an item is changed, and marks and resets it', () => {
    const { controller } = panel();
    const field = screen.getByLabelText('High B');
    fireEvent.change(field, { target: { value: '9' } });
    fireEvent.blur(field);
    expect(controller().values['matrixH']).toEqual([1, 9, 3]);
    expect(controller().changed).toEqual(['matrixH']);
    expect(controller().pending).toEqual(['matrixH']);
    const reset = screen.getByRole('button', { name: 'Reset High to 1, 2, 3' });
    fireEvent.click(reset);
    expect(controller().values['matrixH']).toEqual([1, 2, 3]);
    expect(controller().changed).toEqual([]);
    expect(controller().pending).toEqual([]);
  });

  it('refuses an item out of range, and applies the vector with a restart', () => {
    const { controller, runner } = panel();
    const field = screen.getByLabelText('Medium A');
    fireEvent.change(field, { target: { value: '200' } });
    fireEvent.blur(field);
    expect(controller().values['matrixM']).toEqual([4, 5, 6]);
    expect(screen.getByText(/at most 100/)).toBeTruthy();
    fireEvent.change(field, { target: { value: '50' } });
    fireEvent.blur(field);
    act(() => {
      controller().apply();
    });
    expect(runner.root.parameters['matrixM']).toEqual([50, 5, 6]);
    expect(controller().pending).toEqual([]);
  });
});
