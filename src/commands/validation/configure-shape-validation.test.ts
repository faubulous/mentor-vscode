import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', async () => await import('@src/utilities/mocks/vscode'));

import { configureShapeValidation } from '@src/commands/validation/configure-shape-validation';

const CHOICES: vscode.Command[] = [
	{ title: 'Lower the severity of :ClassShape…', command: 'mentor.command.lowerShapeSeverity', arguments: ['https://example.org/shapes#ClassShape', ':ClassShape', 'sh:Warning'] },
	{ title: 'Exclude :ClassShape from this file', command: 'mentor.command.addValidationConfigurationEntry', arguments: ['exclusions', { shape: 'https://example.org/shapes#ClassShape', files: ['plant.ttl'] }] },
];

describe('configureShapeValidation', () => {
	beforeEach(() => {
		(vscode.commands as any).executeCommand = vi.fn(async () => undefined);
	});

	it('offers the choices and runs the command of the one picked', async () => {
		(vscode.window as any).showQuickPick = vi.fn(async (items: { label: string }[]) => items[1]);

		await configureShapeValidation.handler(':ClassShape', CHOICES);

		expect((vscode.window.showQuickPick as any).mock.calls[0][0].map((item: { label: string }) => item.label)).toEqual(CHOICES.map(choice => choice.title));
		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('mentor.command.addValidationConfigurationEntry', ...CHOICES[1].arguments!);
	});

	it('runs nothing when the pick is dismissed', async () => {
		(vscode.window as any).showQuickPick = vi.fn(async () => undefined);

		await configureShapeValidation.handler(':ClassShape', CHOICES);

		expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
	});
});
