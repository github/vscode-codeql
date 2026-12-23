import { render as reactRender, screen } from "@testing-library/react";
import type { RawResultSet } from "../../../common/raw-result-types";
import { ColumnKind } from "../../../common/raw-result-types";
import { RawTable } from "../RawTable";

describe(RawTable.name, () => {
  const render = (resultSet: Partial<RawResultSet>) =>
    reactRender(
      <RawTable
        databaseUri="test-db-uri"
        resultSet={{
          name: "#select",
          totalRowCount: 0,
          columns: [],
          rows: [],
          ...resultSet,
        }}
        offset={0}
      />,
    );

  it.each([
    { description: "no rows", rows: [] },
    { description: "a single empty row", rows: [[]] },
  ])(
    "renders a message for a nullary result decoded as $description",
    ({ rows }) => {
      render({ totalRowCount: 1, rows });

      expect(
        screen.getByText("This query returned 1 nullary result."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/This query returned no results/),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    },
  );

  it("renders the no results message for a nullary predicate without a result", () => {
    render({ totalRowCount: 0 });

    expect(
      screen.getByText(/This query returned no results/),
    ).toBeInTheDocument();
  });

  it("renders the no results message when there are columns but no results", () => {
    render({ columns: [{ kind: ColumnKind.String }] });

    expect(
      screen.getByText(/This query returned no results/),
    ).toBeInTheDocument();
  });

  it("renders a table for results with columns", () => {
    render({
      totalRowCount: 1,
      columns: [{ kind: ColumnKind.String }],
      rows: [[{ type: "string", value: "foobar" }]],
    });

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("foobar")).toBeInTheDocument();
  });
});
