import { fakeSentence } from "../../app/Support/fake";
import { keyOf } from "../../app/Models/relations";
import { Post, type PostRow } from "../../app/Models/Post";
import type { UserRow } from "../../app/Models/User";
import { Factory, type Attributes } from "./Factory";

/** Factory post. Pakai `forUser()` agar `user_id` pasti valid. */
export class PostFactory extends Factory<PostRow> {
  readonly model = Post;

  definition(): Attributes {
    return {
      user_id: null,
      title: fakeSentence(4),
      body: fakeSentence(8),
      published: true,
    };
  }

  forUser(user: UserRow | number | string): this {
    return this.state({ user_id: keyOf(user) });
  }

  draft(): this {
    return this.state({ published: false });
  }
}
