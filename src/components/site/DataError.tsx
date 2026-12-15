export function DataError({ what = "the matrix" }: { what?: string }) {
  return (
    <p className="cx-alert" role="status">
      The chain could not be read for {what} just now (the public RPC is busy or unreachable from the server). Nothing is shown rather than
      old or invented numbers. Reload in a minute.
    </p>
  );
}
