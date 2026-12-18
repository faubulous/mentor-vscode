import { afterEach, describe, expect, it, vi } from 'vitest';
import 'reflect-metadata';
import * as vscode from 'vscode';
import { SH } from '@faubulous/mentor-rdf';
import { addValidationConfigurationEntry } from './add-validation-configuration-entry';
import { lowerShapeSeverity } from './lower-shape-severity';

const SHAPE = 'https://example.org/shapes#ClassShape';

describe('lowerShapeSeverity', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('offers the severities below the current one and adds an override with the chosen one', async () => {
		const showQuickPick = vi.spyOn(vscode.window, 'showQuickPick').mockResolvedValue('Info' as any);
		const addEntry = vi.spyOn(addValidationConfigurationEntry, 'handler').mockResolvedValue(undefined);

		await lowerShapeSeverity.handler(SHAPE, 'shapes:ClassShape', SH.Violation);

		expect(showQuickPick.mock.calls[0][0]).toEqual(['Warning', 'Info']);
		expect(addEntry).toHaveBeenCalledWith('suppressions', { shape: SHAPE, severity: 'Info' });
	});

	it('adds nothing when no severity is chosen', async () => {
		vi.spyOn(vscode.window, 'showQuickPick').mockResolvedValue(undefined);
		const addEntry = vi.spyOn(addValidationConfigurationEntry, 'handler').mockResolvedValue(undefined);

		await lowerShapeSeverity.handler(SHAPE, 'shapes:ClassShape', SH.Warning);

		expect(addEntry).not.toHaveBeenCalled();
	});
});
