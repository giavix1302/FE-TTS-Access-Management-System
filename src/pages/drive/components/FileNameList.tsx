/** Danh sách tên file trong toast (cuộn được khi dài) */
export function FileNameList({ names }: { names: string[] }) {
  return (
    <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-4">
      {names.map((name, i) => (
        <li key={i} className="break-all">
          {name}
        </li>
      ))}
    </ul>
  );
}
