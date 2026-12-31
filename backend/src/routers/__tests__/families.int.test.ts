import { describe, expect, it } from 'vitest';
import { pool } from '../../db/connection.js';
import { createFamily, createPerson, createScene, createUser } from '../../test/helpers.js';

async function parentWithInvite() {
  const [owner, parent] = [await createUser(), await createUser()];
  const familyId = await createFamily([
    [owner, 'owner'],
    [parent, 'parent'],
  ]);
  const { token } = (await parent.post(`/api/families/${familyId}/invites`, { role: 'parent' }).expect(201)).body.data;
  return { owner, parent, familyId, token };
}

describe('someone who loses access', () => {
  it('cannot come back with an invite they made before they were removed', async () => {
    const { owner, parent, familyId, token } = await parentWithInvite();
    await owner.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.post('/api/invites/accept', { token }).expect(400);
  });

  it('cannot become a parent again with an invite they made before they were made read-only', async () => {
    const { owner, parent, familyId, token } = await parentWithInvite();
    await owner.patch(`/api/families/${familyId}/members/${parent.id}`, { role: 'read_only' }).expect(200);
    await parent.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.post('/api/invites/accept', { token }).expect(400);
  });

  it('takes their own record along, and leaves the rest', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const [own, child] = [await createPerson(familyId, 'Parent'), await createPerson(familyId, 'Child')];
    await pool.query('UPDATE people SET user_id = $1 WHERE id = $2', [parent.id, own]);
    await owner.del(`/api/families/${familyId}/members/${parent.id}`).expect(204);
    await parent.get(`/api/people/${own}`).expect(200);
    await parent.get(`/api/people/${child}`).expect(404);
    await owner.get(`/api/people/${own}`).expect(404);
    await owner.get(`/api/people/${child}`).expect(200);
  });
});

describe('values the database cannot hold', () => {
  it('get a 400', async () => {
    const { owner, personId } = await createScene();
    const visit = { person_id: personId, visit_date: '2024-01-01', visit_type: 'wellness' };
    await owner.post('/api/visits', { ...visit, notes: 'a\u0000b' }).expect(400);
    await owner.post('/api/visits', { ...visit, visit_date: '0000-01-01' }).expect(400);
    await owner.get('/api/illnesses?start_date=2024-02-30').expect(400);
  });
});

describe('moving someone to another family', () => {
  it('is for the owner of the family they leave, and is kept in their history', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const child = await createPerson(familyId, 'Child');
    const [owners, parents] = [await createFamily([[owner, 'owner']]), await createFamily([[parent, 'owner']])];
    await pool.query("UPDATE families SET name = 'Second home' WHERE id = $1", [owners]);

    await parent.put(`/api/people/${child}`, { family_id: parents }).expect(403);
    await owner.put(`/api/people/${child}`, { family_id: parents }).expect(403);
    // Sending the family they are already in is not a move
    await parent.put(`/api/people/${child}`, { family_id: familyId, name: 'Kid' }).expect(200);
    expect((await owner.get(`/api/people/${child}/history`).expect(200)).body.data).toEqual([]);

    await owner.put(`/api/people/${child}`, { family_id: owners }).expect(200);
    await parent.get(`/api/people/${child}`).expect(404);
    const history = await owner.get(`/api/people/${child}/history`).expect(200);
    expect(history.body.data).toMatchObject([
      { action: 'moved', user_name: owner.username, changes: { family: { before: 'Test family', after: 'Second home' } } },
    ]);

    await owner.del(`/api/people/${child}`).expect(204);
    const { rows } = await pool.query("SELECT 1 FROM audit_events WHERE entity_type = 'person' AND entity_id = $1", [child]);
    expect(rows).toEqual([]);
  });
});

describe('deleting someone', () => {
  it('is for the family owner, except for your own record', async () => {
    const { owner, parent, familyId } = await parentWithInvite();
    const [own, child] = [await createPerson(familyId, 'Parent'), await createPerson(familyId, 'Child')];
    await pool.query('UPDATE people SET user_id = $1 WHERE id = $2', [parent.id, own]);
    await parent.del(`/api/people/${child}`).expect(403);
    await owner.del(`/api/people/${own}`).expect(403);
    await parent.del(`/api/people/${own}`).expect(204);
    await owner.del(`/api/people/${child}`).expect(204);
  });
});
