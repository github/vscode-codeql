import * as React from "react";
import type { FunctionComponent } from "react";
import { useCallback } from "react";

import { useGlobals } from "storybook/manager-api";
import {
  ActionList,
  PopoverProvider,
  ToggleButton,
} from "storybook/internal/components";
import { DashboardIcon } from "@storybook/icons";

import { themeNames, VSCodeTheme } from "./theme";

export const ThemeSelector: FunctionComponent = () => {
  const [{ vscodeTheme }, updateGlobals] = useGlobals();

  const changeTheme = useCallback(
    (theme: VSCodeTheme) => {
      updateGlobals({
        vscodeTheme: theme,
      });
    },
    [updateGlobals],
  );

  return (
    <PopoverProvider
      ariaLabel="Theme selection"
      placement="top"
      popover={({ onHide }: { onHide: () => void }) => (
        <ActionList>
          {Object.values(VSCodeTheme).map((theme) => (
            <ActionList.Item active={vscodeTheme === theme} key={theme}>
              <ActionList.Action
                ariaLabel={false}
                onClick={() => {
                  changeTheme(theme);
                  onHide();
                }}
              >
                <ActionList.Text>{themeNames[theme]}</ActionList.Text>
              </ActionList.Action>
            </ActionList.Item>
          ))}
        </ActionList>
      )}
    >
      <ToggleButton
        ariaLabel="Change the theme of the preview"
        padding="small"
        pressed={vscodeTheme !== VSCodeTheme.Dark}
        variant="ghost"
      >
        <DashboardIcon />
      </ToggleButton>
    </PopoverProvider>
  );
};
