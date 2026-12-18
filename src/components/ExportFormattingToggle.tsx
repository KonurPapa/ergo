import React, { useEffect, useState } from 'react';
import { Switch } from './ui';
import { exportIncludesBernFormatting, setExportIncludesBernFormatting } from '../lib/taskAnchors';
import { subscribePrefs } from '../lib/userPrefs';

/**
 * The export option: keep Bern's formatting (hidden task anchors, color tags) in downloaded files, or leave it out
 * for use in other tools (the default).
 */
export const ExportFormattingToggle: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const [include, setInclude] = useState(exportIncludesBernFormatting);
  useEffect(() => subscribePrefs(() => setInclude(exportIncludesBernFormatting())), []);
  return (
    <label
      className="eg-export-toggle"
      title="Bern keeps a hidden anchor on each task line, and color tags on colored text and headers. Leave them out when the file is going to another tool."
    >
      <Switch
        checked={include}
        onChange={(e) => {
          setInclude(e.target.checked);
          setExportIncludesBernFormatting(e.target.checked);
        }}
      />
      <span>{compact ? 'Bern formatting' : 'Include Bern formatting'}</span>
    </label>
  );
};
