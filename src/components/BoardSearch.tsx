import { useNavigate } from 'react-router-dom';
import { Button, Form, TextInput } from '@carbon/react';
import styles from './BoardSearch.module.css';

/** "Find a tag" field that opens that tag's board. */
export default function BoardSearch({ id }: { id: string }) {
  const navigate = useNavigate();
  const browseTag = (formData: FormData) => {
    const tag = String(formData.get('tag') ?? '').trim().replace(/^#/, '');
    if (tag) navigate(`/board/${encodeURIComponent(tag)}`);
  };

  return (
    <Form action={browseTag} className={styles.row}>
      <div className={styles.input}>
        <TextInput
          id={id}
          name="tag"
          labelText="Find a tag"
          hideLabel
          placeholder="Find a tag — e.g. fediverse, books, photography"
          size="lg"
          required
        />
      </div>
      <Button type="submit" size="lg">
        Browse
      </Button>
    </Form>
  );
}
